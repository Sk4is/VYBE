import crypto from 'crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { getDb, type DbUserAvatarRow, type DbUserRow } from './db.ts';
import { getMoodPreferences } from './moods.ts';
import { buildReplaySummaryForUser } from './replay.ts';
import {
  getPlaylistUsageMapForUser,
  getUserStateSummary,
  parseJsonSafe,
} from './userData.ts';

export const SESSION_COOKIE_NAME = 'vybe_sid';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const MAX_AVATAR_BYTES = 1_500_000;

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  hasCustomAvatar: boolean;
  avatarUpdatedAt: number;
  createdAt: number;
  updatedAt: number;
  hasRecoveryKey: boolean;
}

export function detectAvatarMimeFromMagicBytes(
  buf: Buffer
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!buf || buf.length < 12 || buf.length > MAX_AVATAR_BYTES) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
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
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const AVATAR_COLORS = [
  '#4A3BD1',
  '#7969F5',
  '#4800FF',
  '#5B21B6',
  '#4F46E5',
  '#7C3AED',
  '#2563EB',
  '#6D28D9',
];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return 'Password is required.';
  if (raw.length < 8) return 'Password must be at least 8 characters.';
  if (raw.length > 128) return 'Password must be 128 characters or fewer.';
  return null;
}

export function sanitizeDisplayName(raw: unknown, fallbackEmail = ''): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (s.length >= 2) return s.slice(0, 48);
  if (fallbackEmail.includes('@')) {
    return fallbackEmail.split('@')[0].slice(0, 48) || 'Listener';
  }
  return 'Listener';
}

function hashSecretScrypt(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

function verifySecretScrypt(secret: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(secret, salt, 64, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generateRecoveryKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let raw = '';
  for (let i = 0; i < 16; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `VYBE-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

function normalizeRecoveryKeyInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function toPublicUser(row: DbUserRow): AuthUser {
  const avatarUpdatedAt = Number(row.avatar_updated_at || 0);
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarColor: row.avatar_color,
    hasCustomAvatar: avatarUpdatedAt > 0,
    avatarUpdatedAt,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    hasRecoveryKey: Boolean(row.recovery_key_hash),
  };
}

export function isHttpsRequest(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || fwdProto === 'https';
}

export function parseCookieHeader(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function isCrossSiteIframeRequest(req: Request): boolean {
  const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  return dest === 'iframe' || site === 'cross-site';
}

export function parseCookieValuesByName(req: Request, name: string): string[] {
  const header = req.headers.cookie || '';
  const values: string[] = [];
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    if (k !== name) continue;
    const v = part.slice(eq + 1).trim();
    if (!v) continue;
    try {
      values.push(decodeURIComponent(v));
    } catch {
      values.push(v);
    }
  }
  return values;
}

export function buildAuthCookie(
  token: string,
  req: Request,
  maxAgeSec: number,
  options?: { forcePartitioned?: boolean }
): string {
  const encoded = encodeURIComponent(token);
  if (isHttpsRequest(req)) {
    const usePartitioned = options?.forcePartitioned ?? true;
    if (usePartitioned) {
      return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
    }
    return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
  }
  return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function clearAuthCookies(req: Request, res: Response): void {
  res.append('Set-Cookie', buildAuthCookie('', req, 0, { forcePartitioned: false }));
  if (isHttpsRequest(req)) {
    res.append('Set-Cookie', buildAuthCookie('', req, 0, { forcePartitioned: true }));
  }
}

function createSessionForUser(userId: string): { token: string; expiresAt: number } {
  const db = getDb();
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = now + SESSION_TTL_MS;

  db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(now);
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, expiresAt, now, now);

  return { token, expiresAt };
}

function lookupAuthenticatedSession(req: Request): {
  user: AuthUser;
  rawToken: string;
  refreshed: boolean;
} | null {
  const candidateTokens = parseCookieValuesByName(req, SESSION_COOKIE_NAME).filter(
    (tok) => tok.length >= 16
  );
  if (candidateTokens.length === 0) {
    return null;
  }

  const db = getDb();
  const now = Date.now();
  for (const rawToken of candidateTokens) {
    const tokenHash = sha256Hex(rawToken);
    const row = db
      .prepare(
        `SELECT u.*, s.id AS session_id, s.expires_at AS session_expires_at, s.last_seen_at AS session_last_seen_at
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | (DbUserRow & {
          session_id: string;
          session_expires_at: number;
          session_last_seen_at: number;
        })
      | undefined;

    if (!row) continue;
    if (row.session_expires_at <= now) {
      db.prepare('DELETE FROM user_sessions WHERE id = ?').run(row.session_id);
      continue;
    }

    let refreshed = false;
    // Sliding refresh every 15 minutes of active usage
    if (now - row.session_last_seen_at > 15 * 60 * 1000) {
      db.prepare(
        'UPDATE user_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?'
      ).run(now, now + SESSION_TTL_MS, row.session_id);
      refreshed = true;
    }

    return {
      user: toPublicUser(row),
      rawToken,
      refreshed,
    };
  }

  return null;
}

export function getAuthenticatedUser(req: Request): AuthUser | null {
  return lookupAuthenticatedSession(req)?.user ?? null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      error: 'AUTH_REQUIRED',
      message: 'Please sign in to your VYBE account.',
    });
    return;
  }
  (req as Request & { authUser?: AuthUser }).authUser = user;
  next();
}

export function getReqAuthUser(req: Request): AuthUser | null {
  const cached = (req as Request & { authUser?: AuthUser }).authUser;
  if (cached) return cached;
  return getAuthenticatedUser(req);
}

// Sliding-window rate limiter for auth endpoints
const rateBuckets = new Map<string, number[]>();

function checkAuthRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = rateBuckets.get(bucketKey) || [];
  const valid = existing.filter((ts) => ts > cutoff);
  if (valid.length >= maxRequests) {
    const oldest = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(bucketKey, valid);
    return { allowed: false, retryAfterSec };
  }
  valid.push(now);
  rateBuckets.set(bucketKey, valid);
  if (rateBuckets.size > 4000) {
    const firstKey = rateBuckets.keys().next().value;
    if (firstKey) rateBuckets.delete(firstKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return fwd || req.ip || 'unknown';
}

async function sendPasswordResetEmailIfConfigured(params: {
  toEmail: string;
  displayName: string;
  resetUrl: string;
  resetToken: string;
}): Promise<{ sent: boolean; configured: boolean }> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey) {
    return { sent: false, configured: false };
  }
  const fromEmail =
    (process.env.RESEND_FROM_EMAIL || '').trim() || 'VYBE <onboarding@resend.dev>';

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.toEmail],
        subject: 'Reset your VYBE password',
        text: `Hi ${params.displayName},\n\nUse this link or code to reset your VYBE password (expires in 15 minutes):\n\nLink: ${params.resetUrl}\nCode: ${params.resetToken}\n\nIf you did not request this, you can safely ignore this email.`,
      }),
      signal: AbortSignal.timeout(7000),
    });
    return { sent: r.ok, configured: true };
  } catch {
    return { sent: false, configured: true };
  }
}

export function registerAuthAndAccountRoutes(
  app: Express,
  deps: {
    assertAllowedPostOrigin: (req: Request) => boolean;
    clearSpotifyCachesForUser: (userId: string) => void;
    clearLegacySpotifyCookie: (req: Request, res: Response) => void;
  }
): void {
  const { assertAllowedPostOrigin, clearSpotifyCachesForUser, clearLegacySpotifyCookie } =
    deps;

  app.get('/api/auth/me', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionInfo = lookupAuthenticatedSession(req);
    if (!sessionInfo) {
      res.json({ authenticated: false, user: null });
      return;
    }
    if (sessionInfo.refreshed) {
      res.setHeader(
        'Set-Cookie',
        buildAuthCookie(sessionInfo.rawToken, req, Math.floor(SESSION_TTL_MS / 1000))
      );
    }
    res.json({ authenticated: true, user: sessionInfo.user });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`reg:ip:${ip}`, 12, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many signup attempts. Please wait a few minutes.',
      });
      return;
    }

    const body = (req.body || {}) as {
      email?: unknown;
      password?: unknown;
      displayName?: unknown;
    };
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) {
      res.status(400).json({
        error: 'INVALID_EMAIL',
        message: 'Please enter a valid email address.',
      });
      return;
    }

    const pwErr = validatePassword(body.password);
    if (pwErr) {
      res.status(400).json({ error: 'INVALID_PASSWORD', message: pwErr });
      return;
    }

    const displayName = sanitizeDisplayName(body.displayName, email);
    const db = getDb();

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({
        error: 'EMAIL_EXISTS',
        message: 'An account with this email already exists.',
      });
      return;
    }

    const now = Date.now();
    const userId = crypto.randomUUID();
    const passwordHash = hashSecretScrypt(String(body.password));
    const recoveryKey = generateRecoveryKey();
    const recoveryKeyHash = hashSecretScrypt(recoveryKey);
    const avatarColor = pickAvatarColor(email);

    db.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, recovery_key_hash, avatar_color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      email,
      displayName,
      passwordHash,
      recoveryKeyHash,
      avatarColor,
      now,
      now
    );

    db.prepare(
      `INSERT INTO user_state (user_id, updated_at) VALUES (?, ?)`
    ).run(userId, now);

    const { token } = createSessionForUser(userId);
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as unknown as DbUserRow;

    res.setHeader(
      'Set-Cookie',
      buildAuthCookie(token, req, Math.floor(SESSION_TTL_MS / 1000))
    );
    clearLegacySpotifyCookie(req, res);

    res.status(201).json({
      authenticated: true,
      user: toPublicUser(userRow),
      recoveryKey,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const body = (req.body || {}) as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const ip = getClientIp(req);

    const ipLimit = checkAuthRateLimit(`login:ip:${ip}`, 25, 10 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many login attempts. Please wait and try again.',
      });
      return;
    }
    if (email) {
      const emailLimit = checkAuthRateLimit(`login:em:${email}`, 12, 10 * 60 * 1000);
      if (!emailLimit.allowed) {
        res.setHeader('Retry-After', String(emailLimit.retryAfterSec));
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'Too many login attempts for this account. Please wait and try again.',
        });
        return;
      }
    }

    if (!isValidEmail(email) || !password) {
      res.status(400).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Please enter a valid email and password.',
      });
      return;
    }

    const db = getDb();
    const row = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as DbUserRow | undefined;

    if (!row || !verifySecretScrypt(password, row.password_hash)) {
      res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Incorrect email or password.',
      });
      return;
    }

    const { token } = createSessionForUser(row.id);
    res.setHeader(
      'Set-Cookie',
      buildAuthCookie(token, req, Math.floor(SESSION_TTL_MS / 1000))
    );
    clearLegacySpotifyCookie(req, res);

    res.json({
      authenticated: true,
      user: toPublicUser(row),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const candidateTokens = parseCookieValuesByName(req, SESSION_COOKIE_NAME);
    const user = getAuthenticatedUser(req);
    if (user) {
      clearSpotifyCachesForUser(user.id);
    }
    if (candidateTokens.length > 0) {
      const db = getDb();
      const stmt = db.prepare('DELETE FROM user_sessions WHERE token_hash = ?');
      for (const tok of candidateTokens) {
        stmt.run(sha256Hex(tok));
      }
    }

    clearAuthCookies(req, res);
    clearLegacySpotifyCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const ip = getClientIp(req);
    const limit = checkAuthRateLimit(`forgot:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many recovery requests. Please wait a few minutes.',
      });
      return;
    }

    const body = (req.body || {}) as { email?: unknown };
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) {
      res.status(400).json({
        error: 'INVALID_EMAIL',
        message: 'Please enter a valid email address.',
      });
      return;
    }

    const emailConfigured = Boolean((process.env.RESEND_API_KEY || '').trim());
    const db = getDb();
    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as DbUserRow | undefined;

    if (!emailConfigured) {
      res.json({
        ok: true,
        emailConfigured: false,
        canResetWithRecoveryKey: true,
        message:
          'Email delivery is not configured on this server. Enter your account Backup Recovery Key below to reset your password immediately.',
      });
      return;
    }

    if (user) {
      const now = Date.now();
      const resetToken = crypto.randomBytes(24).toString('base64url');
      const tokenHash = sha256Hex(resetToken);
      db.prepare('DELETE FROM password_resets WHERE expires_at <= ? OR user_id = ?').run(
        now,
        user.id
      );
      db.prepare(
        `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), user.id, tokenHash, now + RESET_TOKEN_TTL_MS, now);

      const baseUrl =
        (process.env.APP_URL || '').trim() ||
        `${isHttpsRequest(req) ? 'https' : 'http'}://${req.get('host') || 'localhost:3000'}`;
      const resetUrl = `${baseUrl.replace(/\/+$/, '')}/?resetToken=${encodeURIComponent(resetToken)}`;

      await sendPasswordResetEmailIfConfigured({
        toEmail: user.email,
        displayName: user.display_name,
        resetUrl,
        resetToken,
      });
    }

    res.json({
      ok: true,
      emailConfigured: true,
      canResetWithRecoveryKey: true,
      message:
        'If an account exists for that email, a password reset link and code have been sent. You can also reset directly using your Backup Recovery Key.',
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const ip = getClientIp(req);
    const limit = checkAuthRateLimit(`reset:ip:${ip}`, 15, 15 * 60 * 1000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many reset attempts. Please wait a few minutes.',
      });
      return;
    }

    const body = (req.body || {}) as {
      email?: unknown;
      recoveryKey?: unknown;
      resetToken?: unknown;
      newPassword?: unknown;
    };

    const pwErr = validatePassword(body.newPassword);
    if (pwErr) {
      res.status(400).json({ error: 'INVALID_PASSWORD', message: pwErr });
      return;
    }

    const db = getDb();
    const now = Date.now();
    const resetTokenRaw = typeof body.resetToken === 'string' ? body.resetToken.trim() : '';
    const recoveryKeyInput = normalizeRecoveryKeyInput(body.recoveryKey);
    const email = normalizeEmail(body.email);

    let targetUser: DbUserRow | undefined;

    if (resetTokenRaw) {
      const resetRow = db
        .prepare(
          `SELECT r.id AS reset_id, r.expires_at, r.used_at, u.*
           FROM password_resets r
           JOIN users u ON u.id = r.user_id
           WHERE r.token_hash = ?`
        )
        .get(sha256Hex(resetTokenRaw)) as
        | (DbUserRow & { reset_id: string; expires_at: number; used_at: number | null })
        | undefined;

      if (!resetRow || resetRow.used_at !== null || resetRow.expires_at <= now) {
        res.status(400).json({
          error: 'INVALID_RESET_TOKEN',
          message: 'Password reset code is invalid or expired.',
        });
        return;
      }
      db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(
        now,
        resetRow.reset_id
      );
      targetUser = resetRow;
    } else if (recoveryKeyInput && isValidEmail(email)) {
      const candidate = db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(email) as DbUserRow | undefined;
      if (
        !candidate ||
        !verifySecretScrypt(recoveryKeyInput, candidate.recovery_key_hash)
      ) {
        res.status(401).json({
          error: 'INVALID_RECOVERY_KEY',
          message: 'Email or Backup Recovery Key is incorrect.',
        });
        return;
      }
      targetUser = candidate;
    } else {
      res.status(400).json({
        error: 'MISSING_RECOVERY_PROOF',
        message: 'Provide your email and Backup Recovery Key (or email reset code).',
      });
      return;
    }

    const newPasswordHash = hashSecretScrypt(String(body.newPassword));
    const newRecoveryKey = generateRecoveryKey();
    const newRecoveryKeyHash = hashSecretScrypt(newRecoveryKey);

    db.prepare(
      `UPDATE users SET password_hash = ?, recovery_key_hash = ?, updated_at = ? WHERE id = ?`
    ).run(newPasswordHash, newRecoveryKeyHash, now, targetUser.id);

    // Revoke older sessions for security, then issue fresh session
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(targetUser.id);
    const { token } = createSessionForUser(targetUser.id);
    const updatedRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(targetUser.id) as unknown as DbUserRow;

    res.setHeader(
      'Set-Cookie',
      buildAuthCookie(token, req, Math.floor(SESSION_TTL_MS / 1000))
    );

    res.json({
      ok: true,
      authenticated: true,
      user: toPublicUser(updatedRow),
      recoveryKey: newRecoveryKey,
    });
  });

  app.patch('/api/account/profile', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    const db = getDb();
    const currentRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(authUser.id) as DbUserRow | undefined;
    if (!currentRow) {
      res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Account not found.' });
      return;
    }

    const body = (req.body || {}) as {
      displayName?: unknown;
      email?: unknown;
      avatarColor?: unknown;
      currentPassword?: unknown;
      newPassword?: unknown;
      regenerateRecoveryKey?: unknown;
    };

    const nextDisplayName =
      body.displayName !== undefined
        ? sanitizeDisplayName(body.displayName, currentRow.email)
        : currentRow.display_name;

    let nextAvatarColor = currentRow.avatar_color;
    if (typeof body.avatarColor === 'string') {
      const candidateColor = body.avatarColor.trim().toUpperCase();
      const matched = AVATAR_COLORS.find((c) => c.toUpperCase() === candidateColor);
      if (matched) {
        nextAvatarColor = matched;
      }
    }

    let nextEmail = currentRow.email;
    if (body.email !== undefined) {
      const candidateEmail = normalizeEmail(body.email);
      if (!isValidEmail(candidateEmail)) {
        res.status(400).json({
          error: 'INVALID_EMAIL',
          message: 'Please enter a valid email address.',
        });
        return;
      }
      if (candidateEmail !== currentRow.email.toLowerCase()) {
        const conflict = db
          .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
          .get(candidateEmail, currentRow.id) as { id: string } | undefined;
        if (conflict) {
          res.status(409).json({
            error: 'EMAIL_EXISTS',
            message: 'Another account already uses this email.',
          });
          return;
        }
        nextEmail = candidateEmail;
      }
    }

    let nextPasswordHash = currentRow.password_hash;
    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      const curPw = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      if (!verifySecretScrypt(curPw, currentRow.password_hash)) {
        res.status(401).json({
          error: 'INVALID_PASSWORD',
          message: 'Current password is incorrect.',
        });
        return;
      }
      const pwErr = validatePassword(body.newPassword);
      if (pwErr) {
        res.status(400).json({ error: 'INVALID_PASSWORD', message: pwErr });
        return;
      }
      nextPasswordHash = hashSecretScrypt(body.newPassword);
    }

    let issuedRecoveryKey: string | undefined;
    let nextRecoveryKeyHash = currentRow.recovery_key_hash;
    if (body.regenerateRecoveryKey === true) {
      issuedRecoveryKey = generateRecoveryKey();
      nextRecoveryKeyHash = hashSecretScrypt(issuedRecoveryKey);
    }

    const now = Date.now();
    db.prepare(
      `UPDATE users
       SET display_name = ?, email = ?, avatar_color = ?, password_hash = ?, recovery_key_hash = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextDisplayName,
      nextEmail,
      nextAvatarColor,
      nextPasswordHash,
      nextRecoveryKeyHash,
      now,
      currentRow.id
    );

    const updatedRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(currentRow.id) as unknown as DbUserRow;

    res.json({
      ok: true,
      user: toPublicUser(updatedRow),
      ...(issuedRecoveryKey ? { recoveryKey: issuedRecoveryKey } : {}),
    });
  });

  const rawAvatarParser = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: '1536kb',
  });

  app.put(
    '/api/account/avatar',
    requireAuth,
    rawAvatarParser,
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }

      const authUser = getReqAuthUser(req)!;
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({
          error: 'INVALID_AVATAR_PAYLOAD',
          message: 'Please provide a valid JPEG, PNG, or WebP image.',
        });
        return;
      }

      if (req.body.length > MAX_AVATAR_BYTES) {
        res.status(413).json({
          error: 'AVATAR_TOO_LARGE',
          message: 'Profile photo exceeds the 1.5 MB processed upload limit.',
        });
        return;
      }

      const detectedMime = detectAvatarMimeFromMagicBytes(req.body);
      if (!detectedMime) {
        res.status(415).json({
          error: 'UNSUPPORTED_AVATAR_FORMAT',
          message: 'Only JPEG, PNG, and WebP images are supported.',
        });
        return;
      }

      const db = getDb();
      const now = Date.now();
      let txOpen = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        txOpen = true;
        db.prepare(
          `INSERT INTO user_avatars (user_id, mime_type, image_data, byte_size, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             mime_type = excluded.mime_type,
             image_data = excluded.image_data,
             byte_size = excluded.byte_size,
             updated_at = excluded.updated_at`
        ).run(authUser.id, detectedMime, req.body, req.body.length, now);

        db.prepare(
          'UPDATE users SET avatar_updated_at = ?, updated_at = ? WHERE id = ?'
        ).run(now, now, authUser.id);
        db.exec('COMMIT');
        txOpen = false;
      } catch (err) {
        if (txOpen) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // Ignore rollback error
          }
        }
        console.error(
          `[VYBE Avatar] PUT /api/account/avatar failed for user=${authUser.id}:`,
          err instanceof Error ? err.message : String(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to save profile photo right now.',
        });
        return;
      }

      const updatedRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(authUser.id) as unknown as DbUserRow;

      res.json({
        ok: true,
        user: toPublicUser(updatedRow),
      });
    }
  );

  app.delete('/api/account/avatar', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    const db = getDb();
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM user_avatars WHERE user_id = ?').run(authUser.id);
      db.prepare(
        'UPDATE users SET avatar_updated_at = 0, updated_at = ? WHERE id = ?'
      ).run(now, authUser.id);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error
      }
      console.error(
        `[VYBE Avatar] DELETE /api/account/avatar failed for user=${authUser.id}:`,
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to remove profile photo right now.',
      });
      return;
    }

    const updatedRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(authUser.id) as unknown as DbUserRow;

    res.json({
      ok: true,
      user: toPublicUser(updatedRow),
    });
  });

  app.get(
    '/api/account/avatar/:userId',
    requireAuth,
    (req: Request, res: Response) => {
      const authUser = getReqAuthUser(req)!;
      const requestedId = String(req.params.userId || '').trim();
      if (!requestedId || requestedId !== authUser.id) {
        res.status(403).json({
          error: 'FORBIDDEN',
          message: 'You can only access your own profile photo.',
        });
        return;
      }

      const db = getDb();
      const row = db
        .prepare(
          'SELECT mime_type, image_data, updated_at FROM user_avatars WHERE user_id = ?'
        )
        .get(authUser.id) as
        | Pick<DbUserAvatarRow, 'mime_type' | 'image_data' | 'updated_at'>
        | undefined;

      if (!row || !row.image_data) {
        res.status(404).end();
        return;
      }

      res.setHeader('Content-Type', row.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Cache-Control',
        req.query.v ? 'private, max-age=3600' : 'no-store'
      );
      res.send(Buffer.from(row.image_data));
    }
  );

  app.get('/api/account/export', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    const db = getDb();
    const stateRow = db
      .prepare('SELECT * FROM user_state WHERE user_id = ?')
      .get(authUser.id) as Record<string, unknown> | undefined;
    const spRow = db
      .prepare(
        'SELECT spotify_user_id, display_name, product, country, scope, updated_at FROM spotify_connections WHERE user_id = ?'
      )
      .get(authUser.id) as Record<string, unknown> | undefined;

    const dataSummary = getUserStateSummary(authUser.id);
    void stateRow;

    res.json({
      exportedAt: new Date().toISOString(),
      account: {
        id: authUser.id,
        email: authUser.email,
        displayName: authUser.displayName,
        createdAt: authUser.createdAt,
        updatedAt: authUser.updatedAt,
      },
      spotifyConnection: spRow
        ? {
            connected: true,
            spotifyUserId: spRow.spotify_user_id,
            displayName: spRow.display_name,
            product: spRow.product,
            country: spRow.country,
            scope: spRow.scope,
            updatedAt: spRow.updated_at,
          }
        : { connected: false },
      libraryAndPreferences: {
        settings: parseJsonSafe(dataSummary.rawSettings, null),
        favorites: parseJsonSafe(dataSummary.rawFavorites, []),
        savedAlbums: parseJsonSafe(dataSummary.rawSavedAlbums, []),
        playlists: parseJsonSafe(dataSummary.rawPlaylists, []),
        lyricsOverrides: parseJsonSafe(dataSummary.rawLyricsOverrides, {}),
        metadataOverrides: parseJsonSafe(dataSummary.rawMetadataOverrides, {}),
        playlistUsage: getPlaylistUsageMapForUser(authUser.id),
        moodPreferences: getMoodPreferences(authUser.id),
      },
      replaySummary: buildReplaySummaryForUser(authUser.id, { range: 'all' }),
    });
  });

  app.delete('/api/account', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(authUser.id) as DbUserRow | undefined;

    if (!row || !verifySecretScrypt(password, row.password_hash)) {
      res.status(401).json({
        error: 'INVALID_PASSWORD',
        message: 'Confirm your current password to permanently delete your account.',
      });
      return;
    }

    clearSpotifyCachesForUser(authUser.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(authUser.id);

    clearAuthCookies(req, res);
    clearLegacySpotifyCookie(req, res);
    res.json({ ok: true });
  });
}
