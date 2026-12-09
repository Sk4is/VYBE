import crypto from 'node:crypto';
import { and, desc, eq, inArray, lte, ne, or } from 'drizzle-orm';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  db,
  ensureDatabaseReady,
  ensureLegacySqliteImportedOnce,
  formatSafeDbError,
  googlePendingAuth,
  passwordResets,
  roomMembers,
  spotifyConnections,
  userAvatars,
  users,
  userSessions,
  userState,
  type DbUserRow,
} from './db.ts';
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  getGoogleOAuthConfig,
  GOOGLE_CALLBACK_PATH,
  isAllowedGoogleAuthOrigin,
  PRODUCTION_APP_ORIGIN,
  renderGoogleOAuthPopupHtml,
  resolveGoogleOpenerAndRedirectUri,
  verifyGoogleIdToken,
  type VerifiedGoogleIdentity,
} from './googleOAuth.ts';
import { getMoodPreferences } from './moods.ts';
import { deleteAllLocalTracksForUser } from './localAudio.ts';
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
  authProvider?: string;
  hasPassword?: boolean;
}

export function detectAvatarMimeFromMagicBytes(
  buf: Buffer
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!buf || buf.length < 12 || buf.length > MAX_AVATAR_BYTES) return null;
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
  if (!stored) return false;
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
  const avatarUpdatedAt = Number(row.avatarUpdatedAt || 0);
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    avatarColor: row.avatarColor,
    hasCustomAvatar: avatarUpdatedAt > 0,
    avatarUpdatedAt,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    hasRecoveryKey: Boolean(row.recoveryKeyHash),
    authProvider: row.authProvider || 'password',
    hasPassword: Boolean(row.passwordHash),
  };
}

export function isHttpsRequest(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const fwdSsl = String(req.headers['x-forwarded-ssl'] || '')
    .trim()
    .toLowerCase();
  return req.secure || fwdProto === 'https' || fwdSsl === 'on';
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
    // Same-origin fetch() calls inside an embedded cross-site iframe (such as AI Studio Preview)
    // send sec-fetch-dest: empty and sec-fetch-site: same-origin, so Partitioned must not be
    // gated on sec-fetch-* headers. SameSite=None; Secure; Partitioned works in both iframes
    // and top-level HTTPS contexts.
    const usePartitioned = options?.forcePartitioned ?? true;
    if (usePartitioned) {
      return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
    }
    return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
  }
  return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function clearAuthCookies(req: Request, res: Response): void {
  res.append(
    'Set-Cookie',
    buildAuthCookie('', req, 0, { forcePartitioned: false })
  );
  if (isHttpsRequest(req)) {
    res.append(
      'Set-Cookie',
      buildAuthCookie('', req, 0, { forcePartitioned: true })
    );
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`
    );
  }
}

export function setAuthSessionCookie(
  token: string,
  req: Request,
  res: Response,
  maxAgeSec: number
): void {
  // If the client already carried an older unpartitioned SameSite=Lax cookie on HTTPS,
  // expire that legacy variant before writing the Partitioned session cookie so top-level
  // tabs do not retain duplicate vybe_sid cookies.
  if (
    isHttpsRequest(req) &&
    parseCookieValuesByName(req, SESSION_COOKIE_NAME).length > 0
  ) {
    res.append(
      'Set-Cookie',
      buildAuthCookie('', req, 0, { forcePartitioned: false })
    );
  }
  res.append('Set-Cookie', buildAuthCookie(token, req, maxAgeSec));
}

async function createSessionForUser(
  userId: string
): Promise<{ token: string; expiresAt: number }> {
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = now + SESSION_TTL_MS;

  await db.delete(userSessions).where(lte(userSessions.expiresAt, now));
  await db.insert(userSessions).values({
    id: sessionId,
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
    lastSeenAt: now,
  });

  return { token, expiresAt };
}

type GoogleAccountResolution =
  | { outcome: 'ready'; userRow: DbUserRow }
  | { outcome: 'link_required'; userRow: DbUserRow };

async function resolveGoogleAccountForVerifiedIdentity(
  identity: VerifiedGoogleIdentity
): Promise<GoogleAccountResolution> {
  await ensureDatabaseReady();
  const sub = identity.sub.trim();
  const email = normalizeEmail(identity.email);
  const now = Date.now();

  if (!sub || !isValidEmail(email) || identity.emailVerified !== true) {
    throw new Error('Verified Google identity and email are required.');
  }

  // 1. Match by verified immutable Google subject identifier (uid)
  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, sub))
    .limit(1);
  if (existingByUid[0]) {
    const row = existingByUid[0];
    if (email !== row.email) {
      const emailOwner = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), ne(users.id, row.id)))
        .limit(1);
      if (!emailOwner[0]) {
        const [updated] = await db
          .update(users)
          .set({ email, updatedAt: now })
          .where(eq(users.id, row.id))
          .returning();
        if (updated) return { outcome: 'ready', userRow: updated };
      }
    }
    return { outcome: 'ready', userRow: row };
  }

  // 2. Match by verified email only; protect password-bearing accounts against pre-hijacking
  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existingByEmail[0]) {
    const existingRow = existingByEmail[0];
    if (!existingRow.passwordHash) {
      const [linked] = await db
        .update(users)
        .set({
          uid: sub,
          authProvider: 'google',
          updatedAt: now,
        })
        .where(eq(users.id, existingRow.id))
        .returning();
      return { outcome: 'ready', userRow: linked || existingRow };
    }
    // Password-protected account: require password confirmation (or active session)
    // before attaching Google OAuth subject ID so pre-registered password accounts cannot be hijacked.
    return { outcome: 'link_required', userRow: existingRow };
  }

  // 3. Create brand-new Google-authenticated VYBE account
  const userId = crypto.randomUUID();
  const displayName = sanitizeDisplayName(identity.name, email);
  const avatarColor = pickAvatarColor(email || sub);

  const [created] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(users)
      .values({
        id: userId,
        uid: sub,
        authProvider: 'google',
        email,
        displayName,
        passwordHash: '',
        recoveryKeyHash: '',
        avatarColor,
        avatarUpdatedAt: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx
      .insert(userState)
      .values({ userId, updatedAt: now })
      .onConflictDoNothing();

    return inserted;
  });

  return { outcome: 'ready', userRow: created };
}

async function lookupAuthenticatedSession(req: Request): Promise<{
  user: AuthUser;
  rawToken: string;
  refreshed: boolean;
  hadExpiredOrStaleCookie: boolean;
} | null> {
  await ensureDatabaseReady();
  await ensureLegacySqliteImportedOnce();

  const candidateTokens = parseCookieValuesByName(req, SESSION_COOKIE_NAME).filter(
    (tok) => tok.length >= 16
  );
  let sawExpiredOrUnknownCookie = candidateTokens.length > 0;

  if (candidateTokens.length > 0) {
    const now = Date.now();
    for (const rawToken of candidateTokens) {
      const tokenHash = sha256Hex(rawToken);
      const rows = await db
        .select({
          user: users,
          sessionId: userSessions.id,
          sessionExpiresAt: userSessions.expiresAt,
          sessionLastSeenAt: userSessions.lastSeenAt,
        })
        .from(userSessions)
        .innerJoin(users, eq(users.id, userSessions.userId))
        .where(eq(userSessions.tokenHash, tokenHash))
        .limit(1);

      const row = rows[0];
      if (!row) continue;
      if (Number(row.sessionExpiresAt) <= now) {
        await db.delete(userSessions).where(eq(userSessions.id, row.sessionId));
        continue;
      }

      let refreshed = false;
      if (now - Number(row.sessionLastSeenAt) > 15 * 60 * 1000) {
        await db
          .update(userSessions)
          .set({
            lastSeenAt: now,
            expiresAt: now + SESSION_TTL_MS,
          })
          .where(eq(userSessions.id, row.sessionId));
        refreshed = true;
      }

      return {
        user: toPublicUser(row.user),
        rawToken,
        refreshed,
        hadExpiredOrStaleCookie: false,
      };
    }
  }

  return sawExpiredOrUnknownCookie
    ? {
        user: null as unknown as AuthUser,
        rawToken: '',
        refreshed: false,
        hadExpiredOrStaleCookie: true,
      }
    : null;
}

export async function getAuthenticatedUser(req: Request): Promise<AuthUser | null> {
  const res = await lookupAuthenticatedSession(req);
  return res?.user ?? null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({
        error: 'AUTH_REQUIRED',
        message: 'Please sign in to your VYBE account.',
      });
      return;
    }
    (req as Request & { authUser?: AuthUser }).authUser = user;
    next();
  } catch (err) {
    console.error(
      '[VYBE Auth] requireAuth failed:',
      formatSafeDbError(err)
    );
    res.status(500).json({
      error: 'DATABASE_ERROR',
      message: 'Authentication service temporarily unavailable.',
    });
  }
}

export function getReqAuthUser(req: Request): AuthUser | null {
  return (req as Request & { authUser?: AuthUser }).authUser ?? null;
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
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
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
    (process.env.RESEND_FROM_EMAIL || '').trim() ||
    'VYBE <onboarding@resend.dev>';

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
  const {
    assertAllowedPostOrigin,
    clearSpotifyCachesForUser,
    clearLegacySpotifyCookie,
  } = deps;

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const sessionInfo = await lookupAuthenticatedSession(req);
      if (!sessionInfo || !sessionInfo.user) {
        if (sessionInfo?.hadExpiredOrStaleCookie) {
          clearAuthCookies(req, res);
        }
        res.json({ authenticated: false, user: null });
        return;
      }
      if (sessionInfo.refreshed && sessionInfo.rawToken) {
        setAuthSessionCookie(
          sessionInfo.rawToken,
          req,
          res,
          Math.floor(SESSION_TTL_MS / 1000)
        );
      }
      res.json({ authenticated: true, user: sessionInfo.user });
    } catch (err) {
      console.error(
        '[VYBE Auth] GET /api/auth/me failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Unable to check authentication session.',
      });
    }
  });

  const handleGoogleStart = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`gstart:ip:${ip}`, 25, 10 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many Google sign-in attempts. Please wait a moment.',
      });
      return;
    }

    const cfg = getGoogleOAuthConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        missingEnvVars: cfg.missingEnvVars,
        message:
          cfg.reason ||
          'Google Sign-In is not configured on this server yet.',
      });
      return;
    }

    try {
      await ensureDatabaseReady();
      await ensureLegacySqliteImportedOnce();

      const now = Date.now();
      const requestedOpenerOrigin = String(
        req.query.openerOrigin || req.get('origin') || ''
      ).trim();
      const { openerOrigin, redirectUri } = resolveGoogleOpenerAndRedirectUri(
        req,
        requestedOpenerOrigin
      );

      const state = crypto.randomBytes(24).toString('base64url');
      const nonce = crypto.randomBytes(24).toString('base64url');
      const codeVerifier = crypto.randomBytes(48).toString('base64url');
      const codeChallenge = crypto
        .createHash('sha256')
        .update(codeVerifier)
        .digest('base64url');
      const pollSecret = crypto.randomBytes(32).toString('base64url');
      const pollSecretHash = sha256Hex(pollSecret);

      await db
        .delete(googlePendingAuth)
        .where(lte(googlePendingAuth.expiresAt, now));

      await db.insert(googlePendingAuth).values({
        state,
        codeVerifier,
        nonce,
        pollSecretHash,
        redirectUri,
        openerOrigin,
        status: 'pending',
        expiresAt: now + 10 * 60 * 1000,
        createdAt: now,
      });

      const url = buildGoogleAuthorizationUrl({
        clientId: cfg.clientId,
        redirectUri,
        state,
        nonce,
        codeChallenge,
      });

      res.json({
        url,
        state,
        pollSecret,
        callbackOrigin: new URL(redirectUri).origin,
        openerOrigin,
      });
    } catch (err) {
      console.error(
        '[VYBE Auth] GET /api/auth/google/start failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Could not start Google Sign-In right now.',
      });
    }
  };

  app.get('/api/auth/google/start', handleGoogleStart);
  app.get('/api/auth/google/url', handleGoogleStart);

  const handleGoogleCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`gcb:ip:${ip}`, 35, 10 * 60 * 1000);
    const cfg = getGoogleOAuthConfig();
    const fallbackTargetOrigin =
      cfg.explicitRedirectOrigin || PRODUCTION_APP_ORIGIN;

    if (!ipLimit.allowed) {
      res.status(429).send(
        renderGoogleOAuthPopupHtml({
          ok: false,
          message: 'Too many sign-in attempts. Please wait a few minutes.',
          targetOrigin: fallbackTargetOrigin,
        })
      );
      return;
    }

    const errParam = String(req.query.error || '').trim();
    const code = String(req.query.code || '').trim();
    const state = String(req.query.state || '').trim();

    if (!state) {
      res.status(400).send(
        renderGoogleOAuthPopupHtml({
          ok: false,
          message: 'Missing Google sign-in state parameter. Please try again.',
          targetOrigin: fallbackTargetOrigin,
        })
      );
      return;
    }

    try {
      await ensureDatabaseReady();
      await ensureLegacySqliteImportedOnce();

      const now = Date.now();
      const lockedRows = await db
        .update(googlePendingAuth)
        .set({ status: 'processing' })
        .where(
          and(
            eq(googlePendingAuth.state, state),
            eq(googlePendingAuth.status, 'pending')
          )
        )
        .returning();

      const pending = lockedRows[0];
      const targetOrigin =
        pending?.openerOrigin &&
        isAllowedGoogleAuthOrigin(pending.openerOrigin, req)
          ? pending.openerOrigin
          : fallbackTargetOrigin;

      if (!pending || Number(pending.expiresAt) <= now) {
        if (pending) {
          await db
            .delete(googlePendingAuth)
            .where(eq(googlePendingAuth.state, state));
        }
        res.status(400).send(
          renderGoogleOAuthPopupHtml({
            ok: false,
            message: 'Google sign-in session expired or is invalid. Please try again.',
            targetOrigin,
            state,
          })
        );
        return;
      }

      const markError = async (msg: string, statusCode = 400) => {
        await db
          .update(googlePendingAuth)
          .set({
            status: 'error',
            errorMessage: msg,
            expiresAt: Date.now() + 2 * 60 * 1000,
          })
          .where(eq(googlePendingAuth.state, state));
        res.status(statusCode).send(
          renderGoogleOAuthPopupHtml({
            ok: false,
            message: msg,
            targetOrigin,
            state,
          })
        );
      };

      if (errParam) {
        const msg =
          errParam === 'access_denied'
            ? 'Google sign-in was cancelled.'
            : `Google authorization failed (${errParam}).`;
        await markError(msg, 400);
        return;
      }

      if (!cfg.configured || !code) {
        await markError(
          cfg.reason || 'Google OAuth authorization code missing.',
          400
        );
        return;
      }

      const tokens = await exchangeGoogleAuthorizationCode({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri: pending.redirectUri,
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
      });

      const identity = await verifyGoogleIdToken({
        idToken: tokens.idToken,
        expectedClientId: cfg.clientId,
        expectedNonce: pending.nonce,
      });

      const resolution = await resolveGoogleAccountForVerifiedIdentity(identity);
      const claimCode = crypto.randomBytes(32).toString('base64url');
      const claimCodeHash = sha256Hex(claimCode);

      if (resolution.outcome === 'link_required') {
        await db
          .update(googlePendingAuth)
          .set({
            status: 'link_required',
            claimCodeHash,
            userId: resolution.userRow.id,
            googleSub: identity.sub,
            googleEmail: identity.email,
            googleName: identity.name || null,
            expiresAt: Date.now() + 5 * 60 * 1000,
          })
          .where(eq(googlePendingAuth.state, state));
      } else {
        await db
          .update(googlePendingAuth)
          .set({
            status: 'ready',
            claimCodeHash,
            userId: resolution.userRow.id,
            googleSub: identity.sub,
            googleEmail: identity.email,
            googleName: identity.name || null,
            expiresAt: Date.now() + 2 * 60 * 1000,
          })
          .where(eq(googlePendingAuth.state, state));
      }

      res.send(
        renderGoogleOAuthPopupHtml({
          ok: true,
          message: 'Google account verified. Returning to VYBE...',
          targetOrigin,
          state,
          claimCode,
        })
      );
    } catch (err) {
      console.error(
        '[VYBE Auth] GET /api/auth/google/callback failed:',
        formatSafeDbError(err)
      );
      const errMsg = err instanceof Error ? err.message : '';
      const safeUserMessage = errMsg.startsWith('UNVERIFIED_GOOGLE_EMAIL:')
        ? 'Your Google email must be verified before signing in.'
        : errMsg.startsWith('INVALID_ID_TOKEN:')
          ? 'Could not verify Google identity token.'
          : errMsg.startsWith('GOOGLE_TOKEN_EXCHANGE_FAILED:')
            ? 'Google authorization could not be completed. Verify Client Secret and Redirect URI.'
            : 'Google authentication failed. Please try again.';

      try {
        await db
          .update(googlePendingAuth)
          .set({
            status: 'error',
            errorMessage: safeUserMessage,
            expiresAt: Date.now() + 2 * 60 * 1000,
          })
          .where(eq(googlePendingAuth.state, state));
      } catch {
        // Non-fatal cleanup
      }

      res.status(400).send(
        renderGoogleOAuthPopupHtml({
          ok: false,
          message: safeUserMessage,
          targetOrigin: fallbackTargetOrigin,
          state,
        })
      );
    }
  };

  app.get(
    [GOOGLE_CALLBACK_PATH, `${GOOGLE_CALLBACK_PATH}/`],
    handleGoogleCallback
  );

  app.post('/api/auth/google/poll', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`gpoll:ip:${ip}`, 90, 5 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many status checks. Please try again.',
      });
      return;
    }

    const body = (req.body || {}) as { state?: unknown; pollSecret?: unknown };
    const state = typeof body.state === 'string' ? body.state.trim() : '';
    const pollSecret =
      typeof body.pollSecret === 'string' ? body.pollSecret.trim() : '';

    if (!state || !pollSecret || pollSecret.length < 24) {
      res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'Missing Google sign-in poll parameters.',
      });
      return;
    }

    try {
      await ensureDatabaseReady();
      const rows = await db
        .select()
        .from(googlePendingAuth)
        .where(eq(googlePendingAuth.state, state))
        .limit(1);
      const row = rows[0];
      if (!row || Number(row.expiresAt) <= Date.now()) {
        if (row) {
          await db
            .delete(googlePendingAuth)
            .where(eq(googlePendingAuth.state, state));
        }
        res.status(404).json({
          error: 'OAUTH_STATE_EXPIRED',
          message: 'Google sign-in session expired.',
        });
        return;
      }

      const providedHash = Buffer.from(sha256Hex(pollSecret), 'utf8');
      const storedHash = Buffer.from(row.pollSecretHash, 'utf8');
      if (
        providedHash.length !== storedHash.length ||
        !crypto.timingSafeEqual(providedHash, storedHash)
      ) {
        res.status(403).json({
          error: 'INVALID_POLL_SECRET',
          message: 'Unauthorized poll request.',
        });
        return;
      }

      if (row.status === 'pending' || row.status === 'processing') {
        res.json({ status: 'pending' });
        return;
      }

      if (row.status === 'error') {
        await db
          .delete(googlePendingAuth)
          .where(eq(googlePendingAuth.state, state));
        res.json({
          status: 'error',
          message: row.errorMessage || 'Google authentication failed.',
        });
        return;
      }

      if (row.status === 'ready' || row.status === 'link_required') {
        const freshClaimCode = crypto.randomBytes(32).toString('base64url');
        await db
          .update(googlePendingAuth)
          .set({ claimCodeHash: sha256Hex(freshClaimCode) })
          .where(eq(googlePendingAuth.state, state));
        res.json({
          status: row.status,
          claimCode: freshClaimCode,
          email: row.googleEmail || undefined,
        });
        return;
      }

      res.json({ status: 'pending' });
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/google/poll failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Unable to check Google sign-in progress.',
      });
    }
  });

  app.post('/api/auth/google/complete', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const ip = getClientIp(req);
    const ipLimit = checkAuthRateLimit(`gcomp:ip:${ip}`, 30, 10 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many sign-in completion attempts. Please wait a moment.',
      });
      return;
    }

    const body = (req.body || {}) as {
      claimCode?: unknown;
      linkPassword?: unknown;
    };
    const claimCode =
      typeof body.claimCode === 'string' ? body.claimCode.trim() : '';
    const linkPassword =
      typeof body.linkPassword === 'string' ? body.linkPassword : '';

    if (!claimCode || claimCode.length < 24) {
      res.status(400).json({
        error: 'INVALID_OAUTH_CLAIM',
        message: 'Invalid Google authentication handoff code.',
      });
      return;
    }

    try {
      await ensureDatabaseReady();
      await ensureLegacySqliteImportedOnce();

      const claimHash = sha256Hex(claimCode);
      const pendingRows = await db
        .select()
        .from(googlePendingAuth)
        .where(eq(googlePendingAuth.claimCodeHash, claimHash))
        .limit(1);
      const pending = pendingRows[0];

      if (!pending || Number(pending.expiresAt) <= Date.now() || !pending.userId) {
        if (pending) {
          await db
            .delete(googlePendingAuth)
            .where(eq(googlePendingAuth.state, pending.state));
        }
        res.status(401).json({
          error: 'INVALID_OAUTH_CLAIM',
          message: 'Google sign-in code expired or already used. Please try again.',
        });
        return;
      }

      if (pending.status === 'ready') {
        const consumed = await db
          .delete(googlePendingAuth)
          .where(
            and(
              eq(googlePendingAuth.state, pending.state),
              eq(googlePendingAuth.status, 'ready'),
              eq(googlePendingAuth.claimCodeHash, claimHash)
            )
          )
          .returning();

        if (!consumed[0]) {
          res.status(401).json({
            error: 'INVALID_OAUTH_CLAIM',
            message: 'Google sign-in code already used.',
          });
          return;
        }

        const userRows = await db
          .select()
          .from(users)
          .where(eq(users.id, pending.userId))
          .limit(1);
        const userRow = userRows[0];
        if (!userRow) {
          res.status(404).json({
            error: 'USER_NOT_FOUND',
            message: 'Account not found.',
          });
          return;
        }

        const { token } = await createSessionForUser(userRow.id);
        setAuthSessionCookie(token, req, res, Math.floor(SESSION_TTL_MS / 1000));
        clearLegacySpotifyCookie(req, res);
        res.json({
          authenticated: true,
          user: toPublicUser(userRow),
        });
        return;
      }

      if (pending.status === 'link_required' && pending.googleSub) {
        const userRows = await db
          .select()
          .from(users)
          .where(eq(users.id, pending.userId))
          .limit(1);
        const userRow = userRows[0];
        if (!userRow) {
          await db
            .delete(googlePendingAuth)
            .where(eq(googlePendingAuth.state, pending.state));
          res.status(404).json({
            error: 'USER_NOT_FOUND',
            message: 'Account not found.',
          });
          return;
        }

        const existingSessionUser = await getAuthenticatedUser(req).catch(
          () => null
        );
        const alreadyOwnsSession = existingSessionUser?.id === userRow.id;

        if (!alreadyOwnsSession) {
          if (!linkPassword) {
            res.json({
              authenticated: false,
              needsPasswordLink: true,
              email: pending.googleEmail || userRow.email,
              claimCode,
            });
            return;
          }

          const userLimit = checkAuthRateLimit(
            `glink:u:${userRow.id}`,
            8,
            10 * 60 * 1000
          );
          if (!userLimit.allowed) {
            res.setHeader('Retry-After', String(userLimit.retryAfterSec));
            res.status(429).json({
              error: 'RATE_LIMITED',
              message: 'Too many password verification attempts. Please wait a few minutes.',
            });
            return;
          }

          if (!verifySecretScrypt(linkPassword, userRow.passwordHash)) {
            res.status(401).json({
              error: 'INVALID_CREDENTIALS',
              message: 'Incorrect password for this account.',
            });
            return;
          }
        }

        const consumed = await db
          .delete(googlePendingAuth)
          .where(
            and(
              eq(googlePendingAuth.state, pending.state),
              eq(googlePendingAuth.status, 'link_required'),
              eq(googlePendingAuth.claimCodeHash, claimHash)
            )
          )
          .returning();

        if (!consumed[0]) {
          res.status(401).json({
            error: 'INVALID_OAUTH_CLAIM',
            message: 'Google link request expired. Please try again.',
          });
          return;
        }

        const [linkedUser] = await db
          .update(users)
          .set({
            uid: pending.googleSub,
            authProvider: userRow.passwordHash ? 'linked' : 'google',
            updatedAt: Date.now(),
          })
          .where(eq(users.id, userRow.id))
          .returning();

        const finalUser = linkedUser || userRow;
        const { token } = await createSessionForUser(finalUser.id);
        setAuthSessionCookie(token, req, res, Math.floor(SESSION_TTL_MS / 1000));
        clearLegacySpotifyCookie(req, res);
        res.json({
          authenticated: true,
          linked: true,
          user: toPublicUser(finalUser),
        });
        return;
      }

      res.status(401).json({
        error: 'INVALID_OAUTH_CLAIM',
        message: 'Google sign-in handoff state is invalid.',
      });
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/google/complete failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Could not complete Google Sign-In right now.',
      });
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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

    try {
      await ensureDatabaseReady();
      await ensureLegacySqliteImportedOnce();
      const displayName = sanitizeDisplayName(body.displayName, email);

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing[0]) {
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

      const [userRow] = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(users)
          .values({
            id: userId,
            authProvider: 'password',
            email,
            displayName,
            passwordHash,
            recoveryKeyHash,
            avatarColor,
            avatarUpdatedAt: 0,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await tx.insert(userState).values({
          userId,
          updatedAt: now,
        });

        return inserted;
      });

      const { token } = await createSessionForUser(userId);
      setAuthSessionCookie(token, req, res, Math.floor(SESSION_TTL_MS / 1000));
      clearLegacySpotifyCookie(req, res);

      res.status(201).json({
        authenticated: true,
        user: toPublicUser(userRow),
        recoveryKey,
      });
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/register failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Could not create account right now.',
      });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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
      const emailLimit = checkAuthRateLimit(
        `login:em:${email}`,
        12,
        10 * 60 * 1000
      );
      if (!emailLimit.allowed) {
        res.setHeader('Retry-After', String(emailLimit.retryAfterSec));
        res.status(429).json({
          error: 'RATE_LIMITED',
          message:
            'Too many login attempts for this account. Please wait and try again.',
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

    try {
      await ensureDatabaseReady();
      await ensureLegacySqliteImportedOnce();
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const row = rows[0];

      if (!row || !verifySecretScrypt(password, row.passwordHash)) {
        res.status(401).json({
          error: 'INVALID_CREDENTIALS',
          message: 'Incorrect email or password.',
        });
        return;
      }

      const { token } = await createSessionForUser(row.id);
      setAuthSessionCookie(token, req, res, Math.floor(SESSION_TTL_MS / 1000));
      clearLegacySpotifyCookie(req, res);

      res.json({
        authenticated: true,
        user: toPublicUser(row),
      });
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/login failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Unable to complete login right now.',
      });
    }
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    try {
      const candidateTokens = parseCookieValuesByName(req, SESSION_COOKIE_NAME);
      const user = await getAuthenticatedUser(req);
      if (user) {
        clearSpotifyCachesForUser(user.id);
      }
      if (candidateTokens.length > 0) {
        const hashes = candidateTokens.map(sha256Hex);
        await db
          .delete(userSessions)
          .where(inArray(userSessions.tokenHash, hashes));
      }
    } catch {
      // Non-fatal logout cleanup
    }

    clearAuthCookies(req, res);
    clearLegacySpotifyCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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

    try {
      await ensureDatabaseReady();
      const found = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const user = found[0];

      if (user) {
        const now = Date.now();
        const resetToken = crypto.randomBytes(24).toString('base64url');
        const tokenHash = sha256Hex(resetToken);
        await db
          .delete(passwordResets)
          .where(
            or(
              lte(passwordResets.expiresAt, now),
              eq(passwordResets.userId, user.id)
            )
          );
        await db.insert(passwordResets).values({
          id: crypto.randomUUID(),
          userId: user.id,
          tokenHash,
          expiresAt: now + RESET_TOKEN_TTL_MS,
          createdAt: now,
        });

        const baseUrl =
          (process.env.APP_URL || '').trim() ||
          `${isHttpsRequest(req) ? 'https' : 'http'}://${
            req.get('host') || 'localhost:3000'
          }`;
        const resetUrl = `${baseUrl.replace(/\/+$/, '')}/?resetToken=${encodeURIComponent(resetToken)}`;

        await sendPasswordResetEmailIfConfigured({
          toEmail: user.email,
          displayName: user.displayName,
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
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/forgot-password failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Unable to initiate password recovery right now.',
      });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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

    try {
      await ensureDatabaseReady();
      const now = Date.now();
      const resetTokenRaw =
        typeof body.resetToken === 'string' ? body.resetToken.trim() : '';
      const recoveryKeyInput = normalizeRecoveryKeyInput(body.recoveryKey);
      const email = normalizeEmail(body.email);

      let targetUser: DbUserRow | undefined;

      if (resetTokenRaw) {
        const rows = await db
          .select({
            resetId: passwordResets.id,
            expiresAt: passwordResets.expiresAt,
            usedAt: passwordResets.usedAt,
            user: users,
          })
          .from(passwordResets)
          .innerJoin(users, eq(users.id, passwordResets.userId))
          .where(eq(passwordResets.tokenHash, sha256Hex(resetTokenRaw)))
          .limit(1);
        const resetRow = rows[0];
        if (
          !resetRow ||
          resetRow.usedAt !== null ||
          Number(resetRow.expiresAt) <= now
        ) {
          res.status(400).json({
            error: 'INVALID_RESET_TOKEN',
            message: 'Password reset code is invalid or expired.',
          });
          return;
        }
        await db
          .update(passwordResets)
          .set({ usedAt: now })
          .where(eq(passwordResets.id, resetRow.resetId));
        targetUser = resetRow.user;
      } else if (recoveryKeyInput && isValidEmail(email)) {
        const candidates = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        const candidate = candidates[0];
        if (
          !candidate ||
          !verifySecretScrypt(recoveryKeyInput, candidate.recoveryKeyHash)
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
          message:
            'Provide your email and Backup Recovery Key (or email reset code).',
        });
        return;
      }

      const newPasswordHash = hashSecretScrypt(String(body.newPassword));
      const newRecoveryKey = generateRecoveryKey();
      const newRecoveryKeyHash = hashSecretScrypt(newRecoveryKey);

      const [updatedRow] = await db.transaction(async (tx) => {
        const updated = await tx
          .update(users)
          .set({
            passwordHash: newPasswordHash,
            recoveryKeyHash: newRecoveryKeyHash,
            authProvider: targetUser!.uid ? 'linked' : 'password',
            updatedAt: now,
          })
          .where(eq(users.id, targetUser!.id))
          .returning();

        await tx
          .delete(userSessions)
          .where(eq(userSessions.userId, targetUser!.id));
        return updated;
      });

      const { token } = await createSessionForUser(targetUser.id);
      setAuthSessionCookie(token, req, res, Math.floor(SESSION_TTL_MS / 1000));

      res.json({
        ok: true,
        authenticated: true,
        user: toPublicUser(updatedRow),
        recoveryKey: newRecoveryKey,
      });
    } catch (err) {
      console.error(
        '[VYBE Auth] POST /api/auth/reset-password failed:',
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Could not reset password right now.',
      });
    }
  });

  app.patch('/api/account/profile', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    try {
      const found = await db
        .select()
        .from(users)
        .where(eq(users.id, authUser.id))
        .limit(1);
      const currentRow = found[0];
      if (!currentRow) {
        res
          .status(404)
          .json({ error: 'USER_NOT_FOUND', message: 'Account not found.' });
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
          : currentRow.displayName;

      let nextAvatarColor = currentRow.avatarColor;
      if (typeof body.avatarColor === 'string') {
        const candidateColor = body.avatarColor.trim().toUpperCase();
        const matched = AVATAR_COLORS.find(
          (c) => c.toUpperCase() === candidateColor
        );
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
          const conflict = await db
            .select({ id: users.id })
            .from(users)
            .where(
              and(eq(users.email, candidateEmail), ne(users.id, currentRow.id))
            )
            .limit(1);
          if (conflict[0]) {
            res.status(409).json({
              error: 'EMAIL_EXISTS',
              message: 'Another account already uses this email.',
            });
            return;
          }
          nextEmail = candidateEmail;
        }
      }

      let nextPasswordHash = currentRow.passwordHash;
      let nextAuthProvider = currentRow.authProvider;
      if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
        if (currentRow.passwordHash) {
          const curPw =
            typeof body.currentPassword === 'string' ? body.currentPassword : '';
          if (!verifySecretScrypt(curPw, currentRow.passwordHash)) {
            res.status(401).json({
              error: 'INVALID_PASSWORD',
              message: 'Current password is incorrect.',
            });
            return;
          }
        }
        const pwErr = validatePassword(body.newPassword);
        if (pwErr) {
          res.status(400).json({ error: 'INVALID_PASSWORD', message: pwErr });
          return;
        }
        nextPasswordHash = hashSecretScrypt(body.newPassword);
        nextAuthProvider = currentRow.uid ? 'linked' : 'password';
      }

      let issuedRecoveryKey: string | undefined;
      let nextRecoveryKeyHash = currentRow.recoveryKeyHash;
      if (body.regenerateRecoveryKey === true) {
        issuedRecoveryKey = generateRecoveryKey();
        nextRecoveryKeyHash = hashSecretScrypt(issuedRecoveryKey);
      }

      const now = Date.now();
      const [updatedRow] = await db
        .update(users)
        .set({
          displayName: nextDisplayName,
          email: nextEmail,
          avatarColor: nextAvatarColor,
          passwordHash: nextPasswordHash,
          recoveryKeyHash: nextRecoveryKeyHash,
          authProvider: nextAuthProvider,
          updatedAt: now,
        })
        .where(eq(users.id, currentRow.id))
        .returning();

      res.json({
        ok: true,
        user: toPublicUser(updatedRow),
        ...(issuedRecoveryKey ? { recoveryKey: issuedRecoveryKey } : {}),
      });
    } catch (err) {
      console.error(
        `[VYBE Auth] PATCH /api/account/profile failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Could not update profile right now.',
      });
    }
  });

  const rawAvatarParser = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: '1536kb',
  });

  app.put(
    '/api/account/avatar',
    requireAuth,
    rawAvatarParser,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res
          .status(403)
          .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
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

      const now = Date.now();
      try {
        const updatedRow = await db.transaction(async (tx) => {
          await tx
            .insert(userAvatars)
            .values({
              userId: authUser.id,
              mimeType: detectedMime,
              imageData: req.body as Buffer,
              byteSize: (req.body as Buffer).length,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: userAvatars.userId,
              set: {
                mimeType: detectedMime,
                imageData: req.body as Buffer,
                byteSize: (req.body as Buffer).length,
                updatedAt: now,
              },
            });

          const [u] = await tx
            .update(users)
            .set({ avatarUpdatedAt: now, updatedAt: now })
            .where(eq(users.id, authUser.id))
            .returning();
          return u;
        });

        res.json({
          ok: true,
          user: toPublicUser(updatedRow),
        });
      } catch (err) {
        console.error(
          `[VYBE Avatar] PUT /api/account/avatar failed for user=${authUser.id}:`,
          formatSafeDbError(err)
        );
        res.status(500).json({
          error: 'DATABASE_ERROR',
          message: 'Failed to save profile photo right now.',
        });
      }
    }
  );

  app.delete('/api/account/avatar', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    const now = Date.now();
    try {
      const updatedRow = await db.transaction(async (tx) => {
        await tx.delete(userAvatars).where(eq(userAvatars.userId, authUser.id));
        const [u] = await tx
          .update(users)
          .set({ avatarUpdatedAt: 0, updatedAt: now })
          .where(eq(users.id, authUser.id))
          .returning();
        return u;
      });

      res.json({
        ok: true,
        user: toPublicUser(updatedRow),
      });
    } catch (err) {
      console.error(
        `[VYBE Avatar] DELETE /api/account/avatar failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to remove profile photo right now.',
      });
    }
  });

  const serveAvatar = async (
    req: Request,
    res: Response,
    allowRoomCoMembers: boolean
  ) => {
    const authUser = getReqAuthUser(req)!;
    const requestedId = String(req.params.userId || '').trim();
    if (!requestedId) {
      res.status(400).end();
      return;
    }

    let allowed = requestedId === authUser.id;
    if (!allowed && allowRoomCoMembers) {
      const viewerRooms = await db
        .select({ roomId: roomMembers.roomId })
        .from(roomMembers)
        .where(eq(roomMembers.userId, authUser.id));
      const viewerRoomIds = viewerRooms.map((r) => r.roomId);
      if (viewerRoomIds.length > 0) {
        const shared = await db
          .select({ userId: roomMembers.userId })
          .from(roomMembers)
          .where(
            and(
              eq(roomMembers.userId, requestedId),
              inArray(roomMembers.roomId, viewerRoomIds)
            )
          )
          .limit(1);
        allowed = Boolean(shared[0]);
      }
    }

    if (!allowed) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: 'You can only access authorized profile photos.',
      });
      return;
    }

    const rows = await db
      .select({
        mimeType: userAvatars.mimeType,
        imageData: userAvatars.imageData,
        updatedAt: userAvatars.updatedAt,
      })
      .from(userAvatars)
      .where(eq(userAvatars.userId, requestedId))
      .limit(1);
    const row = rows[0];

    if (!row || !row.imageData) {
      res.status(404).end();
      return;
    }

    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      req.query.v ? 'private, max-age=3600' : 'no-store'
    );
    res.send(Buffer.from(row.imageData));
  };

  app.get('/api/account/avatar/:userId', requireAuth, async (req: Request, res: Response) => {
    try {
      await serveAvatar(req, res, false);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/api/auth/avatar/:userId', requireAuth, async (req: Request, res: Response) => {
    try {
      await serveAvatar(req, res, true);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/api/account/export', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const [spRows, dataSummary, playlistUsageMap, moodPrefs, replaySummary] =
        await Promise.all([
          db
            .select({
              spotifyUserId: spotifyConnections.spotifyUserId,
              displayName: spotifyConnections.displayName,
              product: spotifyConnections.product,
              country: spotifyConnections.country,
              scope: spotifyConnections.scope,
              updatedAt: spotifyConnections.updatedAt,
            })
            .from(spotifyConnections)
            .where(eq(spotifyConnections.userId, authUser.id))
            .limit(1),
          getUserStateSummary(authUser.id),
          getPlaylistUsageMapForUser(authUser.id),
          getMoodPreferences(authUser.id),
          buildReplaySummaryForUser(authUser.id, { range: 'all' }),
        ]);
      const spRow = spRows[0];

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
              spotifyUserId: spRow.spotifyUserId,
              displayName: spRow.displayName,
              product: spRow.product,
              country: spRow.country,
              scope: spRow.scope,
              updatedAt: spRow.updatedAt,
            }
          : { connected: false },
        libraryAndPreferences: {
          settings: parseJsonSafe(dataSummary.rawSettings, null),
          favorites: parseJsonSafe(dataSummary.rawFavorites, []),
          savedAlbums: parseJsonSafe(dataSummary.rawSavedAlbums, []),
          playlists: parseJsonSafe(dataSummary.rawPlaylists, []),
          lyricsOverrides: parseJsonSafe(dataSummary.rawLyricsOverrides, {}),
          metadataOverrides: parseJsonSafe(dataSummary.rawMetadataOverrides, {}),
          playbackQueue: parseJsonSafe(dataSummary.rawPlaybackQueue, null),
          playlistSortPrefs: parseJsonSafe(dataSummary.rawPlaylistSortPrefs, {}),
          playlistUsage: playlistUsageMap,
          moodPreferences: moodPrefs,
        },
        replaySummary,
      });
    } catch (err) {
      console.error(
        `[VYBE Auth] GET /api/account/export failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to export account data.',
      });
    }
  });

  app.delete('/api/account', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res
        .status(403)
        .json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as { password?: unknown; confirmEmail?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    try {
      const found = await db
        .select()
        .from(users)
        .where(eq(users.id, authUser.id))
        .limit(1);
      const row = found[0];

      if (!row) {
        res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Account not found.' });
        return;
      }

      if (row.passwordHash) {
        if (!verifySecretScrypt(password, row.passwordHash)) {
          res.status(401).json({
            error: 'INVALID_PASSWORD',
            message:
              'Confirm your current password to permanently delete your account.',
          });
          return;
        }
      } else {
        const confirmEmail = normalizeEmail(body.confirmEmail);
        if (confirmEmail && confirmEmail !== row.email.toLowerCase()) {
          res.status(401).json({
            error: 'INVALID_CREDENTIALS',
            message: 'Confirmation email does not match your account.',
          });
          return;
        }
      }

      clearSpotifyCachesForUser(authUser.id);
      await deleteAllLocalTracksForUser(authUser.id).catch(() => {});
      await db.delete(users).where(eq(users.id, authUser.id));

      clearAuthCookies(req, res);
      clearLegacySpotifyCookie(req, res);
      res.json({ ok: true });
    } catch (err) {
      console.error(
        `[VYBE Auth] DELETE /api/account failed for user=${authUser.id}:`,
        formatSafeDbError(err)
      );
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to delete account right now.',
      });
    }
  });
}
