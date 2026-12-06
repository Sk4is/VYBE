import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { VYBE_DB_PATH } from './db.ts';

const TOKEN_PREFIX = 'enc:v1:';
let cachedFallbackSecret: string | null = null;

function resolveConfiguredEnvSecret(): string | null {
  const candidates = [
    process.env.VYBE_TOKEN_ENCRYPTION_KEY,
    process.env.VYBE_SESSION_SECRET,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim().replace(/^["']|["']$/g, '');
    if (trimmed.length >= 16) return trimmed;
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function getPersistentKeyFilePath(): string {
  return path.join(path.dirname(VYBE_DB_PATH), '.vybe-token-secret');
}

function resolveOrCreatePersistentFallbackSecret(): string {
  if (cachedFallbackSecret) return cachedFallbackSecret;
  const keyFile = getPersistentKeyFilePath();
  try {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (existing.length >= 16) {
      cachedFallbackSecret = existing;
      return existing;
    }
  } catch {
    // Key file not created yet
  }

  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  const generated = crypto.randomBytes(32).toString('base64url');
  try {
    fs.writeFileSync(keyFile, `${generated}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    cachedFallbackSecret = generated;
    return generated;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
      const raced = fs.readFileSync(keyFile, 'utf8').trim();
      if (raced.length >= 16) {
        cachedFallbackSecret = raced;
        return raced;
      }
    }
    cachedFallbackSecret = generated;
    return generated;
  }
}

export function hasConfiguredTokenEncryptionSecret(): boolean {
  return resolveConfiguredEnvSecret() !== null;
}

function getEncryptionKey(): Buffer {
  const secret =
    resolveConfiguredEnvSecret() || resolveOrCreatePersistentFallbackSecret();
  return crypto
    .createHash('sha256')
    .update(`vybe-oauth-token-encryption-v1:${secret}`)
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
