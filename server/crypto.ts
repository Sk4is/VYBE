import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import {
  appConfig,
  db,
  ensureDatabaseReady,
  formatSafeDbError,
} from '../src/db/index.ts';

const TOKEN_PREFIX = 'enc:v1:';
const CONFIG_KEY = 'token_encryption_fallback_key';
let cachedFallbackSecret: string | null = null;
let inflightFallbackPromise: Promise<string> | null = null;

function resolveConfiguredEnvSecret(): string | null {
  const candidates = [
    process.env.VYBE_TOKEN_ENCRYPTION_KEY,
    process.env.VYBE_SESSION_SECRET,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim().replace(/^["']|["']$/g, '');
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function readLegacyFileSecretIfPresent(): string | null {
  const configuredPath = (process.env.VYBE_DB_PATH || '').trim();
  const baseDir = configuredPath
    ? path.dirname(
        path.isAbsolute(configuredPath)
          ? configuredPath
          : path.resolve(process.cwd(), configuredPath)
      )
    : path.resolve(process.cwd(), '.vybe-cache');
  const keyFile = path.join(baseDir, '.vybe-token-secret');
  try {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing.length >= 16) return existing;
  } catch {
    // Optional legacy secret file
  }
  return null;
}

export async function ensureTokenEncryptionReady(): Promise<void> {
  if (resolveConfiguredEnvSecret() || cachedFallbackSecret) return;
  if (inflightFallbackPromise) {
    await inflightFallbackPromise;
    return;
  }

  inflightFallbackPromise = (async () => {
    try {
      await ensureDatabaseReady();
      const rows = await db
        .select()
        .from(appConfig)
        .where(eq(appConfig.key, CONFIG_KEY))
        .limit(1);
      if (rows[0]?.value && rows[0].value.length >= 16) {
        cachedFallbackSecret = rows[0].value;
        return rows[0].value;
      }

      const candidate =
        readLegacyFileSecretIfPresent() ||
        crypto.randomBytes(32).toString('base64url');
      await db
        .insert(appConfig)
        .values({
          key: CONFIG_KEY,
          value: candidate,
          updatedAt: Date.now(),
        })
        .onConflictDoNothing();

      const reloaded = await db
        .select()
        .from(appConfig)
        .where(eq(appConfig.key, CONFIG_KEY))
        .limit(1);
      const finalSecret = reloaded[0]?.value || candidate;
      cachedFallbackSecret = finalSecret;
      return finalSecret;
    } catch (err) {
      console.error(
        '[VYBE Crypto] Failed to read/persist token encryption config:',
        formatSafeDbError(err)
      );
      const legacy = readLegacyFileSecretIfPresent();
      if (legacy) {
        cachedFallbackSecret = legacy;
        return legacy;
      }
      const ephemeral = crypto.randomBytes(32).toString('base64url');
      cachedFallbackSecret = ephemeral;
      return ephemeral;
    } finally {
      inflightFallbackPromise = null;
    }
  })();

  await inflightFallbackPromise;
}

export function hasConfiguredTokenEncryptionSecret(): boolean {
  return resolveConfiguredEnvSecret() !== null;
}

function getEncryptionKey(): Buffer {
  const secret =
    resolveConfiguredEnvSecret() ||
    cachedFallbackSecret ||
    readLegacyFileSecretIfPresent() ||
    'vybe-uninitialized-fallback';
  return crypto
    .createHash('sha256')
    .update(`vybe-oauth-token-encryption-v1:${secret}`)
    .digest();
}

export function getMediaSigningSecretKey(): Buffer {
  const secret =
    resolveConfiguredEnvSecret() ||
    cachedFallbackSecret ||
    readLegacyFileSecretIfPresent() ||
    'vybe-uninitialized-fallback';
  return crypto
    .createHash('sha256')
    .update(`vybe-local-media-url-signing-v1:${secret}`)
    .digest();
}

export function isEncryptedToken(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(TOKEN_PREFIX);
}

export function encryptSecretToken(
  plain: string | null | undefined
): string | null {
  if (!plain || typeof plain !== 'string') return null;
  if (isEncryptedToken(plain)) return plain;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${TOKEN_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecretToken(
  stored: string | null | undefined
): { value: string | null; wasPlaintext: boolean; decryptFailed: boolean } {
  if (!stored || typeof stored !== 'string') {
    return { value: null, wasPlaintext: false, decryptFailed: false };
  }
  if (!isEncryptedToken(stored)) {
    return { value: stored, wasPlaintext: true, decryptFailed: false };
  }

  const rest = stored.slice(TOKEN_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    return { value: null, wasPlaintext: false, decryptFailed: true };
  }

  const [ivB64, tagB64, cipherB64] = parts;
  if (!ivB64 || !tagB64 || !cipherB64) {
    return { value: null, wasPlaintext: false, decryptFailed: true };
  }

  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(cipherB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) {
      return { value: null, wasPlaintext: false, decryptFailed: true };
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
    return { value: plain, wasPlaintext: false, decryptFailed: false };
  } catch {
    return { value: null, wasPlaintext: false, decryptFailed: true };
  }
}
