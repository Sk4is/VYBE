import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

export type StorageProviderKind = 's3' | 'local-fs';

// Backblaze B2 free tier is 10 GB (10,000,000,000 bytes).
// Keep a conservative application-level ceiling strictly below 10 GB.
export const B2_FREE_TIER_BYTES = 10_000_000_000;
export const DEFAULT_BUCKET_QUOTA_BYTES = 8_000_000_000; // 8 GB conservative cap
export const MAX_BUCKET_QUOTA_BYTES = 9_000_000_000; // 9 GB hard safety cap
export const MIN_BUCKET_QUOTA_BYTES = 50 * 1024 * 1024; // 50 MB floor for tests

export function getBucketQuotaBytes(): number {
  const raw = (
    process.env.S3_BUCKET_QUOTA_BYTES ||
    process.env.VYBE_STORAGE_BUCKET_QUOTA_BYTES ||
    ''
  ).trim();
  if (!raw) return DEFAULT_BUCKET_QUOTA_BYTES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_BUCKET_QUOTA_BYTES;
  return Math.min(
    MAX_BUCKET_QUOTA_BYTES,
    Math.max(MIN_BUCKET_QUOTA_BYTES, Math.floor(parsed))
  );
}

export interface StorageDiagnostics {
  provider: StorageProviderKind;
  providerLabel: string;
  configuredS3: boolean;
  persistentAcrossRedeploys: boolean;
  persistent: boolean;
  uploadReady: boolean;
  ephemeralFallbackBlocked: boolean;
  missingS3EnvVars: string[];
  optionalS3EnvVars: string[];
  bucketName: string | null;
  bucket: string | null;
  region: string | null;
  endpointHost: string | null;
  rootDir: string | null;
  bucketQuotaBytes: number;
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

export class StorageServiceError extends Error {
  readonly code = 'STORAGE_UNAVAILABLE';
  readonly statusCode: number;

  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'StorageServiceError';
    this.statusCode = statusCode;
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

export interface StorageUsageSnapshot {
  provider: StorageProviderKind;
  verified: boolean;
  versionAware: boolean;
  bucketTotalBytes: number;
  bucketActiveBytes: number;
  bucketVersionAndDeletedBytes: number;
  bucketQuotaBytes: number;
  userTotalBytes: number;
  userActiveBytes: number;
  userVersionAndDeletedBytes: number;
  objectCount: number;
  versionCount: number;
  deleteMarkerCount: number;
  error?: string;
}

const REQUIRED_S3_ENV_VARS = [
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_REGION',
] as const;

const OPTIONAL_S3_ENV_VARS = [
  'S3_FORCE_PATH_STYLE',
  'S3_BUCKET_QUOTA_BYTES',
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

function readEnvWithLegacyFallback(primary: string, legacy: string): string {
  const pVal = (process.env[primary] || '').trim();
  if (pVal) return pVal;
  return (process.env[legacy] || '').trim();
}

function isValidS3EndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    // Allow plain http only for loopback integration tests (never production endpoints)
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '::1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveS3Config(): {
  config: S3StorageConfig | null;
  missingEnvVars: string[];
} {
  const accessKeyId = readEnvWithLegacyFallback(
    'S3_ACCESS_KEY_ID',
    'VYBE_STORAGE_ACCESS_KEY_ID'
  );
  const secretAccessKey = readEnvWithLegacyFallback(
    'S3_SECRET_ACCESS_KEY',
    'VYBE_STORAGE_SECRET_ACCESS_KEY'
  );
  const bucket = readEnvWithLegacyFallback('S3_BUCKET', 'VYBE_STORAGE_BUCKET');
  const rawEndpoint = readEnvWithLegacyFallback(
    'S3_ENDPOINT',
    'VYBE_STORAGE_ENDPOINT'
  ).replace(/\/+$/, '');
  const region = readEnvWithLegacyFallback('S3_REGION', 'VYBE_STORAGE_REGION');

  const missingEnvVars: string[] = [];
  if (!accessKeyId) missingEnvVars.push('S3_ACCESS_KEY_ID');
  if (!secretAccessKey) missingEnvVars.push('S3_SECRET_ACCESS_KEY');
  if (!bucket) missingEnvVars.push('S3_BUCKET');
  if (!rawEndpoint || !isValidS3EndpointUrl(rawEndpoint)) {
    missingEnvVars.push('S3_ENDPOINT');
  }
  if (!region) missingEnvVars.push('S3_REGION');

  if (missingEnvVars.length > 0) {
    return { config: null, missingEnvVars };
  }

  const forcePathStyleEnv = readEnvWithLegacyFallback(
    'S3_FORCE_PATH_STYLE',
    'VYBE_STORAGE_FORCE_PATH_STYLE'
  ).toLowerCase();
  const forcePathStyle =
    forcePathStyleEnv === 'true' ||
    (forcePathStyleEnv !== 'false' && Boolean(rawEndpoint));

  return {
    config: {
      bucket,
      region,
      endpointUrl: rawEndpoint,
      accessKeyId,
      secretAccessKey,
      forcePathStyle,
    },
    missingEnvVars: [],
  };
}

function detectS3ProviderLabel(endpointHost: string | null): string {
  if (!endpointHost) return 'S3 Object Storage';
  const lower = endpointHost.toLowerCase();
  if (lower.includes('backblazeb2.com')) return 'Backblaze B2';
  if (lower.includes('r2.cloudflarestorage.com')) return 'Cloudflare R2';
  if (lower.includes('amazonaws.com')) return 'AWS S3';
  return 'S3 Object Storage';
}

export function getStorageDiagnostics(): StorageDiagnostics {
  const { config, missingEnvVars } = resolveS3Config();
  const bucketQuotaBytes = getBucketQuotaBytes();
  if (config) {
    let endpointHost: string | null = null;
    try {
      endpointHost = new URL(config.endpointUrl).host;
    } catch {
      endpointHost = null;
    }
    return {
      provider: 's3',
      providerLabel: detectS3ProviderLabel(endpointHost),
      configuredS3: true,
      persistentAcrossRedeploys: true,
      persistent: true,
      uploadReady: true,
      ephemeralFallbackBlocked: false,
      missingS3EnvVars: [],
      optionalS3EnvVars: [...OPTIONAL_S3_ENV_VARS],
      bucketName: config.bucket,
      bucket: config.bucket,
      region: config.region,
      endpointHost,
      rootDir: null,
      bucketQuotaBytes,
    };
  }

  const runningOnCloudRunOrProd = isCloudRuntimeEnvironment();
  const missingList = missingEnvVars.length
    ? missingEnvVars
    : [...REQUIRED_S3_ENV_VARS];

  return {
    provider: 'local-fs',
    providerLabel: 'Local Disk',
    configuredS3: false,
    persistentAcrossRedeploys: false,
    persistent: false,
    uploadReady: !runningOnCloudRunOrProd,
    ephemeralFallbackBlocked: runningOnCloudRunOrProd,
    missingS3EnvVars: missingList,
    optionalS3EnvVars: [...OPTIONAL_S3_ENV_VARS],
    bucketName: null,
    bucket: null,
    region: null,
    endpointHost: null,
    rootDir: resolveLocalStorageDir(),
    bucketQuotaBytes,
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

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3UriPath(p: string): string {
  return p
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256HexBuf(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function buildCanonicalQueryString(query?: Record<string, string>): string {
  if (!query) return '';
  const entries = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort((a, b) => {
      if (a[0] < b[0]) return -1;
      if (a[0] > b[0]) return 1;
      if (a[1] < b[1]) return -1;
      if (a[1] > b[1]) return 1;
      return 0;
    });
  return entries.map(([k, v]) => `${k}=${v}`).join('&');
}

function buildS3RequestTarget(
  cfg: S3StorageConfig,
  key: string,
  query?: Record<string, string>
): {
  url: string;
  host: string;
  canonicalUri: string;
  canonicalQuery: string;
} {
  const base = new URL(cfg.endpointUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  const cleanKey = key === '' ? '' : sanitizeStorageKey(key);
  const canonicalQuery = buildCanonicalQueryString(query);
  const querySuffix = canonicalQuery ? `?${canonicalQuery}` : '';

  if (cfg.forcePathStyle) {
    const fullPath = cleanKey
      ? `${basePath}/${encodeS3UriPath(cfg.bucket)}/${encodeS3UriPath(cleanKey)}`
      : `${basePath}/${encodeS3UriPath(cfg.bucket)}`;
    const url = `${base.protocol}//${base.host}${fullPath}${querySuffix}`;
    return { url, host: base.host, canonicalUri: fullPath, canonicalQuery };
  }

  const host = `${cfg.bucket}.${base.host}`;
  const fullPath = cleanKey ? `${basePath}/${encodeS3UriPath(cleanKey)}` : `${basePath}/`;
  const url = `${base.protocol}//${host}${fullPath}${querySuffix}`;
  return { url, host, canonicalUri: fullPath, canonicalQuery };
}

export function signS3Request(params: {
  cfg: S3StorageConfig;
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  key: string;
  payloadHash: string;
  query?: Record<string, string>;
  extraHeaders?: Record<string, string>;
}): { url: string; headers: Record<string, string> } {
  const { cfg, method, key, payloadHash, query, extraHeaders = {} } = params;
  const target = buildS3RequestTarget(cfg, key, query);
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
    target.canonicalQuery,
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

export function createPresignedS3GetUrl(params: {
  key: string;
  expiresInSeconds?: number;
  cfg?: S3StorageConfig;
}): string {
  const resolvedCfg = params.cfg ?? resolveS3Config().config;
  if (!resolvedCfg) {
    const { missingEnvVars } = resolveS3Config();
    throw new StorageConfigurationError(
      'Object storage credentials are not configured.',
      missingEnvVars
    );
  }
  const expiresIn = Math.min(
    900,
    Math.max(60, Math.round(params.expiresInSeconds ?? 300))
  );
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${resolvedCfg.region}/s3/aws4_request`;

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${resolvedCfg.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  };

  const target = buildS3RequestTarget(resolvedCfg, params.key, queryParams);
  const canonicalRequest = [
    'GET',
    target.canonicalUri,
    target.canonicalQuery,
    `host:${target.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256HexBuf(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${resolvedCfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, resolvedCfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  return `${target.url}&X-Amz-Signature=${signature}`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readXmlTagText(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = re.exec(block);
  if (!m) return null;
  return decodeXmlEntities(m[1].trim());
}

interface ParsedS3BucketSummary {
  versionAware: boolean;
  bucketTotalBytes: number;
  bucketActiveBytes: number;
  bucketVersionAndDeletedBytes: number;
  objectCount: number;
  versionCount: number;
  deleteMarkerCount: number;
  entries: Array<{ key: string; size: number; isLatest: boolean }>;
}

const S3_USAGE_CACHE_TTL_MS = 15_000;
let cachedS3Summary: {
  cacheKey: string;
  fetchedAt: number;
  summary: ParsedS3BucketSummary;
} | null = null;

export function invalidateStorageUsageCache(): void {
  cachedS3Summary = null;
}

async function fetchS3BucketSummary(cfg: S3StorageConfig): Promise<ParsedS3BucketSummary> {
  const cacheKey = `${cfg.endpointUrl}|${cfg.bucket}|${cfg.region}`;
  if (
    cachedS3Summary &&
    cachedS3Summary.cacheKey === cacheKey &&
    Date.now() - cachedS3Summary.fetchedAt < S3_USAGE_CACHE_TTL_MS
  ) {
    return cachedS3Summary.summary;
  }

  const emptyHash = sha256HexBuf('');
  const entries: Array<{ key: string; size: number; isLatest: boolean }> = [];
  let bucketTotalBytes = 0;
  let bucketActiveBytes = 0;
  let bucketVersionAndDeletedBytes = 0;
  let versionCount = 0;
  let deleteMarkerCount = 0;
  let activeKeyCount = 0;

  let useVersionsApi = true;
  let keyMarker: string | null = null;
  let versionIdMarker: string | null = null;

  for (let page = 0; page < 50; page += 1) {
    const query: Record<string, string> = {
      versions: '',
      'max-keys': '1000',
    };
    if (keyMarker) query['key-marker'] = keyMarker;
    if (versionIdMarker) query['version-id-marker'] = versionIdMarker;

    const signed = signS3Request({
      cfg,
      method: 'GET',
      key: '',
      payloadHash: emptyHash,
      query,
    });
    const resp = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: AbortSignal.timeout(12_000),
    });

    if (
      page === 0 &&
      (resp.status === 400 ||
        resp.status === 403 ||
        resp.status === 404 ||
        resp.status === 501)
    ) {
      useVersionsApi = false;
      break;
    }

    if (!resp.ok) {
      throw new StorageServiceError(
        `Backblaze B2 object version listing failed (HTTP ${resp.status}).`,
        503
      );
    }

    const xml = await resp.text();
    const versionMatches = xml.match(/<Version>[\s\S]*?<\/Version>/gi) || [];
    for (const block of versionMatches) {
      const key = readXmlTagText(block, 'Key') || '';
      const sizeRaw = Number(readXmlTagText(block, 'Size') || 0);
      const size = Number.isFinite(sizeRaw) && sizeRaw > 0 ? Math.floor(sizeRaw) : 0;
      const isLatest =
        (readXmlTagText(block, 'IsLatest') || '').toLowerCase() === 'true';

      versionCount += 1;
      bucketTotalBytes += size;
      if (isLatest) {
        activeKeyCount += 1;
        bucketActiveBytes += size;
      } else {
        bucketVersionAndDeletedBytes += size;
      }
      entries.push({ key, size, isLatest });
    }

    const dmMatches = xml.match(/<DeleteMarker>[\s\S]*?<\/DeleteMarker>/gi) || [];
    deleteMarkerCount += dmMatches.length;

    const isTruncated =
      (readXmlTagText(xml, 'IsTruncated') || '').toLowerCase() === 'true';
    if (!isTruncated) break;
    keyMarker = readXmlTagText(xml, 'NextKeyMarker');
    versionIdMarker = readXmlTagText(xml, 'NextVersionIdMarker');
    if (!keyMarker) break;
  }

  if (!useVersionsApi) {
    let continuationToken: string | null = null;
    for (let page = 0; page < 50; page += 1) {
      const query: Record<string, string> = {
        'list-type': '2',
        'max-keys': '1000',
      };
      if (continuationToken) query['continuation-token'] = continuationToken;

      const signed = signS3Request({
        cfg,
        method: 'GET',
        key: '',
        payloadHash: emptyHash,
        query,
      });
      const resp = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) {
        throw new StorageServiceError(
          `Backblaze B2 object listing failed (HTTP ${resp.status}).`,
          503
        );
      }
      const xml = await resp.text();
      const contentsMatches = xml.match(/<Contents>[\s\S]*?<\/Contents>/gi) || [];
      for (const block of contentsMatches) {
        const key = readXmlTagText(block, 'Key') || '';
        const sizeRaw = Number(readXmlTagText(block, 'Size') || 0);
        const size = Number.isFinite(sizeRaw) && sizeRaw > 0 ? Math.floor(sizeRaw) : 0;
        activeKeyCount += 1;
        versionCount += 1;
        bucketTotalBytes += size;
        bucketActiveBytes += size;
        entries.push({ key, size, isLatest: true });
      }
      const isTruncated =
        (readXmlTagText(xml, 'IsTruncated') || '').toLowerCase() === 'true';
      if (!isTruncated) break;
      continuationToken = readXmlTagText(xml, 'NextContinuationToken');
      if (!continuationToken) break;
    }
  }

  const summary: ParsedS3BucketSummary = {
    versionAware: useVersionsApi,
    bucketTotalBytes,
    bucketActiveBytes,
    bucketVersionAndDeletedBytes,
    objectCount: activeKeyCount,
    versionCount,
    deleteMarkerCount,
    entries,
  };
  cachedS3Summary = { cacheKey, fetchedAt: Date.now(), summary };
  return summary;
}

async function scanLocalStorageUsage(
  userPrefix?: string
): Promise<{
  bucketTotalBytes: number;
  userTotalBytes: number;
  objectCount: number;
}> {
  const root = path.resolve(resolveLocalStorageDir());
  let bucketTotalBytes = 0;
  let userTotalBytes = 0;
  let objectCount = 0;

  async function walk(dir: string): Promise<void> {
    let items: fs.Dirent[];
    try {
      items = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        await walk(fullPath);
      } else if (item.isFile() && !item.name.endsWith('.tmp')) {
        try {
          const st = await fsp.stat(fullPath);
          const sz = Math.max(0, st.size);
          bucketTotalBytes += sz;
          objectCount += 1;
          if (userPrefix) {
            const rel = path.relative(root, fullPath).replace(/\\/g, '/');
            if (rel.startsWith(userPrefix)) {
              userTotalBytes += sz;
            }
          }
        } catch {
          // Ignore file disappearing concurrently
        }
      }
    }
  }

  await walk(root);
  return { bucketTotalBytes, userTotalBytes, objectCount };
}

export async function getStorageUsageSnapshot(
  userId?: string,
  options?: { failSoft?: boolean }
): Promise<StorageUsageSnapshot> {
  const bucketQuotaBytes = getBucketQuotaBytes();
  const userPrefix = userId ? `users/${sanitizeStorageKey(userId)}/` : undefined;
  const { config: s3 } = resolveS3Config();

  if (s3) {
    try {
      const summary = await fetchS3BucketSummary(s3);
      let userTotalBytes = 0;
      let userActiveBytes = 0;
      let userVersionAndDeletedBytes = 0;

      if (userPrefix) {
        for (const item of summary.entries) {
          if (item.key.startsWith(userPrefix)) {
            userTotalBytes += item.size;
            if (item.isLatest) {
              userActiveBytes += item.size;
            } else {
              userVersionAndDeletedBytes += item.size;
            }
          }
        }
      }

      return {
        provider: 's3',
        verified: true,
        versionAware: summary.versionAware,
        bucketTotalBytes: summary.bucketTotalBytes,
        bucketActiveBytes: summary.bucketActiveBytes,
        bucketVersionAndDeletedBytes: summary.bucketVersionAndDeletedBytes,
        bucketQuotaBytes,
        userTotalBytes,
        userActiveBytes,
        userVersionAndDeletedBytes,
        objectCount: summary.objectCount,
        versionCount: summary.versionCount,
        deleteMarkerCount: summary.deleteMarkerCount,
      };
    } catch (err) {
      if (options?.failSoft) {
        return {
          provider: 's3',
          verified: false,
          versionAware: false,
          bucketTotalBytes: 0,
          bucketActiveBytes: 0,
          bucketVersionAndDeletedBytes: 0,
          bucketQuotaBytes,
          userTotalBytes: 0,
          userActiveBytes: 0,
          userVersionAndDeletedBytes: 0,
          objectCount: 0,
          versionCount: 0,
          deleteMarkerCount: 0,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to read Backblaze B2 bucket storage usage.',
        };
      }
      if (err instanceof StorageServiceError) throw err;
      throw new StorageServiceError(
        'Could not reach Backblaze B2 to verify available storage quota. Existing tracks and metadata were preserved.',
        503
      );
    }
  }

  const localScan = await scanLocalStorageUsage(userPrefix);
  return {
    provider: 'local-fs',
    verified: true,
    versionAware: false,
    bucketTotalBytes: localScan.bucketTotalBytes,
    bucketActiveBytes: localScan.bucketTotalBytes,
    bucketVersionAndDeletedBytes: 0,
    bucketQuotaBytes,
    userTotalBytes: localScan.userTotalBytes,
    userActiveBytes: localScan.userTotalBytes,
    userVersionAndDeletedBytes: 0,
    objectCount: localScan.objectCount,
    versionCount: localScan.objectCount,
    deleteMarkerCount: 0,
  };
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
    let resp: globalThis.Response;
    try {
      resp = await fetch(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: new Uint8Array(params.body),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new StorageServiceError(
        'Network error while uploading audio to Backblaze B2. Your existing tracks and metadata were preserved.',
        503
      );
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      const status = resp.status >= 500 || resp.status === 429 ? 503 : 502;
      throw new StorageServiceError(
        `Object storage PUT failed (${resp.status}): ${text.slice(0, 180)}`,
        status
      );
    }
    invalidateStorageUsageCache();
    return { provider: 's3', key: cleanKey };
  }

  if (isCloudRuntimeEnvironment()) {
    throw new StorageConfigurationError(
      'Permanent cloud audio storage is not configured on this server. Configure Backblaze B2 (S3-compatible) before uploading persistent MP3 files.',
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
  const { config: s3, missingEnvVars } = resolveS3Config();

  if (params.provider === 's3') {
    if (!s3) {
      throw new StorageConfigurationError(
        'Backblaze B2 credentials are missing for S3-stored media object.',
        missingEnvVars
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
    let resp: globalThis.Response;
    try {
      resp = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new StorageServiceError(
        'Network error while streaming audio from Backblaze B2.',
        503
      );
    }

    if (resp.status === 404) return 'not-found';
    if (resp.status === 416) return 'unsatisfiable';
    if (!resp.ok || !resp.body) {
      throw new StorageServiceError(
        `Object storage GET failed (${resp.status}).`,
        resp.status >= 500 || resp.status === 429 ? 503 : 502
      );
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
    try {
      const resp = await fetch(signed.url, {
        method: 'DELETE',
        headers: signed.headers,
        signal: AbortSignal.timeout(15_000),
      });
      invalidateStorageUsageCache();
      if (!resp.ok && resp.status !== 404) {
        console.warn(
          `[VYBE Storage] Failed to delete S3 object ${cleanKey} (${resp.status})`
        );
      }
    } catch {
      console.warn(
        `[VYBE Storage] Network error while deleting S3 object ${cleanKey}`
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
