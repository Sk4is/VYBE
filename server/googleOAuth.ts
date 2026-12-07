import crypto from 'node:crypto';
import type { Request } from 'express';

export const GOOGLE_CALLBACK_PATH = '/api/auth/google/callback';
export const PRODUCTION_APP_ORIGIN = 'https://vybe-music-player.ai.studio';
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

function cleanEnvValue(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  explicitRedirectUri: string;
  explicitRedirectOrigin: string | null;
  configured: boolean;
  missingEnvVars: string[];
  reason: string | null;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig {
  const clientId = cleanEnvValue(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = cleanEnvValue(process.env.GOOGLE_CLIENT_SECRET);
  const redirectRaw = cleanEnvValue(process.env.GOOGLE_REDIRECT_URI);

  let explicitRedirectUri = '';
  let explicitRedirectOrigin: string | null = null;
  let redirectError: string | null = null;

  if (redirectRaw) {
    try {
      const parsed = new URL(redirectRaw);
      const isHttps = parsed.protocol === 'https:';
      const isLocal =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (isHttps || isLocal) {
        explicitRedirectUri = parsed.toString();
        explicitRedirectOrigin = parsed.origin;
      } else {
        redirectError =
          'GOOGLE_REDIRECT_URI must use HTTPS (or http://localhost for local development).';
      }
    } catch {
      redirectError = 'GOOGLE_REDIRECT_URI is not a valid URL.';
    }
  }

  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missingEnvVars.push('GOOGLE_CLIENT_SECRET');

  const configured = Boolean(clientId && clientSecret && !redirectError);
  let reason: string | null = null;
  if (missingEnvVars.length === 2) {
    reason =
      'Google Sign-In is not configured on this server (missing GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).';
  } else if (!clientId) {
    reason =
      'Google Sign-In is not configured on this server (missing GOOGLE_CLIENT_ID).';
  } else if (!clientSecret) {
    reason =
      'Google Sign-In is not configured on this server (missing GOOGLE_CLIENT_SECRET).';
  } else if (redirectError) {
    reason = redirectError;
  }

  return {
    clientId,
    clientSecret,
    explicitRedirectUri,
    explicitRedirectOrigin,
    configured,
    missingEnvVars,
    reason,
  };
}

export function getRequestOriginFromHeaders(req: Request): string | null {
  const fwdHost = String(req.get('x-forwarded-host') || '')
    .split(',')[0]
    .trim();
  const host = fwdHost || String(req.get('host') || '').trim();
  if (!host) return null;

  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isLocalHost =
    host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto =
    fwdProto === 'https' || req.secure
      ? 'https'
      : isLocalHost
        ? 'http'
        : 'https';

  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

function isPermittedVybeHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === 'vybe-music-player.ai.studio' ||
    h.endsWith('.ai.studio') ||
    h.endsWith('.run.app')
  );
}

export function isAllowedGoogleAuthOrigin(
  candidateOrigin: string,
  req?: Request
): boolean {
  if (!candidateOrigin) return false;
  let parsed: URL;
  try {
    parsed = new URL(candidateOrigin);
  } catch {
    return false;
  }
  if (parsed.origin !== candidateOrigin) return false;

  const isLocal =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocal) return false;

  if (parsed.origin === PRODUCTION_APP_ORIGIN) return true;

  const cfg = getGoogleOAuthConfig();
  if (cfg.explicitRedirectOrigin && parsed.origin === cfg.explicitRedirectOrigin) {
    return true;
  }

  const appUrlRaw = cleanEnvValue(process.env.APP_URL);
  if (appUrlRaw) {
    try {
      if (new URL(appUrlRaw).origin === parsed.origin) return true;
    } catch {
      // Ignore malformed APP_URL
    }
  }

  if (req) {
    const reqOrigin = getRequestOriginFromHeaders(req);
    if (reqOrigin && reqOrigin === parsed.origin && isPermittedVybeHostname(parsed.hostname)) {
      return true;
    }
  }

  return isLocal;
}

export function resolveGoogleOpenerAndRedirectUri(
  req: Request,
  requestedOpenerOrigin?: string
): { openerOrigin: string; redirectUri: string } {
  const cfg = getGoogleOAuthConfig();
  const reqOrigin = getRequestOriginFromHeaders(req);
  const appUrlRaw = cleanEnvValue(process.env.APP_URL);
  let appUrlOrigin: string | null = null;
  if (appUrlRaw) {
    try {
      appUrlOrigin = new URL(appUrlRaw).origin;
    } catch {
      appUrlOrigin = null;
    }
  }

  const fallbackOrigin =
    (reqOrigin && isAllowedGoogleAuthOrigin(reqOrigin, req) ? reqOrigin : null) ||
    appUrlOrigin ||
    cfg.explicitRedirectOrigin ||
    PRODUCTION_APP_ORIGIN;

  const openerOrigin =
    requestedOpenerOrigin && isAllowedGoogleAuthOrigin(requestedOpenerOrigin, req)
      ? requestedOpenerOrigin
      : fallbackOrigin;

  const redirectUri =
    cfg.explicitRedirectUri || `${openerOrigin}${GOOGLE_CALLBACK_PATH}`;

  return { openerOrigin, redirectUri };
}

export function buildGoogleAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set('client_id', params.clientId);
  authUrl.searchParams.set('redirect_uri', params.redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', params.state);
  authUrl.searchParams.set('nonce', params.nonce);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', params.codeChallenge);
  authUrl.searchParams.set('prompt', 'select_account');
  authUrl.searchParams.set('access_type', 'online');
  return authUrl.toString();
}

export async function exchangeGoogleAuthorizationCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ idToken: string; accessToken: string }> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code_verifier: params.codeVerifier,
  });

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });

  const payload = (await response.json().catch(() => null)) as {
    access_token?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  } | null;

  if (!response.ok || !payload?.id_token) {
    const errCode = payload?.error || `http_${response.status}`;
    const errDesc =
      payload?.error_description || 'Google token exchange failed.';
    throw new Error(`GOOGLE_TOKEN_EXCHANGE_FAILED:${errCode}:${errDesc}`);
  }

  return {
    idToken: payload.id_token,
    accessToken: payload.access_token || '',
  };
}

interface GoogleJwk extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwksCacheEntry {
  keys: GoogleJwk[];
  expiresAt: number;
}

let cachedJwks: JwksCacheEntry | null = null;
let inflightJwks: Promise<GoogleJwk[]> | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 300;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 300;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed < 60) return 60;
  return Math.min(parsed, 21600);
}

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }
  if (inflightJwks) return inflightJwks;

  inflightJwks = (async () => {
    const res = await fetch(GOOGLE_JWKS_URL, {
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Google JWKS (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { keys?: GoogleJwk[] };
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    if (keys.length === 0) {
      throw new Error('Google JWKS response contained no signing keys.');
    }
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
    cachedJwks = {
      keys,
      expiresAt: Date.now() + maxAgeSec * 1000,
    };
    return keys;
  })().finally(() => {
    inflightJwks = null;
  });

  return inflightJwks;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(raw) as T;
}

function timingSafeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: true;
  name?: string;
  picture?: string;
}

export async function verifyGoogleIdToken(params: {
  idToken: string;
  expectedClientId: string;
  expectedNonce: string;
}): Promise<VerifiedGoogleIdentity> {
  const parts = params.idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_ID_TOKEN:Malformed JWT structure.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new Error('INVALID_ID_TOKEN:Incomplete JWT segments.');
  }

  let header: { alg?: unknown; kid?: unknown; typ?: unknown };
  let claims: {
    iss?: unknown;
    aud?: unknown;
    azp?: unknown;
    sub?: unknown;
    email?: unknown;
    email_verified?: unknown;
    nonce?: unknown;
    exp?: unknown;
    iat?: unknown;
    nbf?: unknown;
    name?: unknown;
    picture?: unknown;
  };

  try {
    header = decodeBase64UrlJson(headerB64);
    claims = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new Error('INVALID_ID_TOKEN:Unable to decode JWT JSON.');
  }

  const alg = typeof header.alg === 'string' ? header.alg : '';
  const kid = typeof header.kid === 'string' ? header.kid : '';
  if ((alg !== 'RS256' && alg !== 'ES256') || !kid) {
    throw new Error('INVALID_ID_TOKEN:Unsupported JWT signing algorithm or missing key ID.');
  }

  let jwks = await fetchGoogleJwks(false);
  let jwk = jwks.find(
    (k) => k.kid === kid && (!k.use || k.use === 'sig')
  );
  if (!jwk) {
    jwks = await fetchGoogleJwks(true);
    jwk = jwks.find(
      (k) => k.kid === kid && (!k.use || k.use === 'sig')
    );
  }
  if (!jwk) {
    throw new Error('INVALID_ID_TOKEN:Unknown Google signing key.');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
  const signature = Buffer.from(signatureB64, 'base64url');

  const verifiedSig =
    alg === 'ES256'
      ? crypto.verify(
          'sha256',
          signingInput,
          { key: publicKey, dsaEncoding: 'ieee-p1363' },
          signature
        )
      : crypto.verify('RSA-SHA256', signingInput, publicKey, signature);

  if (!verifiedSig) {
    throw new Error('INVALID_ID_TOKEN:Cryptographic signature verification failed.');
  }

  const iss = typeof claims.iss === 'string' ? claims.iss : '';
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    throw new Error('INVALID_ID_TOKEN:Untrusted token issuer.');
  }

  const audMatches =
    typeof claims.aud === 'string'
      ? claims.aud === params.expectedClientId
      : Array.isArray(claims.aud) && claims.aud.includes(params.expectedClientId);
  if (!audMatches) {
    throw new Error('INVALID_ID_TOKEN:Token audience mismatch.');
  }
  if (
    typeof claims.azp === 'string' &&
    claims.azp !== params.expectedClientId
  ) {
    throw new Error('INVALID_ID_TOKEN:Authorized party mismatch.');
  }

  const nowMs = Date.now();
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= nowMs - 30_000) {
    throw new Error('INVALID_ID_TOKEN:Identity token has expired.');
  }
  if (typeof claims.nbf === 'number' && claims.nbf * 1000 > nowMs + 30_000) {
    throw new Error('INVALID_ID_TOKEN:Identity token is not valid yet.');
  }

  const nonce = typeof claims.nonce === 'string' ? claims.nonce : '';
  if (!nonce || !timingSafeEqualUtf8(nonce, params.expectedNonce)) {
    throw new Error('INVALID_ID_TOKEN:Nonce verification failed.');
  }

  const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
  if (!sub || sub.length > 255) {
    throw new Error('INVALID_ID_TOKEN:Missing Google subject identifier.');
  }

  const emailRaw = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!emailRaw || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRaw)) {
    throw new Error('INVALID_ID_TOKEN:Missing or invalid Google email.');
  }

  if (claims.email_verified !== true) {
    throw new Error('UNVERIFIED_GOOGLE_EMAIL:Google account email is not verified.');
  }

  return {
    sub,
    email: emailRaw,
    emailVerified: true,
    name: typeof claims.name === 'string' ? claims.name.trim() : undefined,
    picture:
      typeof claims.picture === 'string' ? claims.picture.trim() : undefined,
  };
}

function escapeHtmlText(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderGoogleOAuthPopupHtml(payload: {
  ok: boolean;
  message: string;
  targetOrigin: string;
  state?: string;
  claimCode?: string;
}): string {
  const safeMsg = escapeHtmlText(payload.message);
  let safeOrigin = PRODUCTION_APP_ORIGIN;
  if (payload.targetOrigin) {
    try {
      const parsed = new URL(payload.targetOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        safeOrigin = parsed.origin;
      }
    } catch {
      // Keep default safe origin
    }
  }

  const hashRedirect =
    payload.ok && payload.claimCode
      ? `${safeOrigin}/#google_claim=${encodeURIComponent(payload.claimCode)}&state=${encodeURIComponent(payload.state || '')}`
      : `${safeOrigin}/`;

  const postMsgData = JSON.stringify(
    payload.ok
      ? {
          type: 'VYBE_GOOGLE_AUTH_SUCCESS',
          claimCode: payload.claimCode || '',
          state: payload.state || '',
        }
      : {
          type: 'VYBE_GOOGLE_AUTH_ERROR',
          message: payload.message,
          state: payload.state || '',
        }
  ).replace(/</g, '\\u003c');

  const serializedOrigin = JSON.stringify(safeOrigin).replace(/</g, '\\u003c');
  const serializedRedirect = JSON.stringify(hashRedirect).replace(/</g, '\\u003c');
  const safeHref = escapeHtmlText(hashRedirect);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#08070D">
  <title>VYBE · Google</title>
</head>
<body style="background:#08070D;color:#F8F7FF;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100dvh;margin:0;padding:16px">
  <div style="text-align:center;padding:28px;max-width:390px;width:100%;border:1px solid rgba(185,174,255,0.16);border-radius:20px;background:#14111F">
    <div style="font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:${payload.ok ? '#6ee7b7' : '#fda4af'};margin-bottom:10px">
      ${payload.ok ? 'Google Sign-In' : 'Google Sign-In Error'}
    </div>
    <p style="font-size:14px;line-height:1.55;margin:0 0 18px 0;color:#e4e4e7">${safeMsg}</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      <a id="vybe-return-link" href="${safeHref}" style="display:inline-flex;align-items:center;justify-content:center;background:#4A3BD1;color:#F8F7FF;text-decoration:none;border-radius:12px;padding:10px 18px;font-size:13px;font-weight:600">
        Volver a VYBE · Return to VYBE
      </a>
      <button id="vybe-close-btn" type="button" onclick="window.close()" style="background:rgba(255,255,255,0.1);color:#F8F7FF;border:1px solid rgba(255,255,255,0.16);border-radius:12px;padding:10px 16px;font-size:12px;cursor:pointer">
        Cerrar
      </button>
    </div>
  </div>
  <script>
    (function () {
      var msg = ${postMsgData};
      var targetOrigin = ${serializedOrigin};
      var returnUrl = ${serializedRedirect};
      var hasOpener = false;
      try {
        if (window.opener && !window.opener.closed) {
          hasOpener = true;
          window.opener.postMessage(msg, targetOrigin);
        }
      } catch (e) {}
      if (hasOpener) {
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, ${payload.ok ? '220' : '1800'});
      } else {
        var closeBtn = document.getElementById('vybe-close-btn');
        if (closeBtn) closeBtn.style.display = 'none';
        ${payload.ok ? 'setTimeout(function () { window.location.replace(returnUrl); }, 240);' : ''}
      }
    })();
  </script>
</body>
</html>`;
}
