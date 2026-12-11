import dns from 'node:dns/promises';
import net from 'node:net';

const EXACT_ALLOWED_IMAGE_HOSTS = new Set([
  'i.scdn.co',
  'mosaic.scdn.co',
  'image-cdn-ak.spotifycdn.com',
  'image-cdn-fa.spotifycdn.com',
  'seed-mix-image.spotifycdn.com',
  'charts-images.scdn.co',
  'blend-playlist-covers.spotifycdn.com',
  'wrapped-images.spotifycdn.com',
  'dailymix-images.scdn.co',
  'newjams-images.scdn.co',
  'thisis-images.spotifycdn.com',
  'coverartarchive.org',
  'archive.org',
  'lh3.googleusercontent.com',
]);

export function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (EXACT_ALLOWED_IMAGE_HOSTS.has(host)) return true;
  return (
    host.endsWith('.scdn.co') ||
    host.endsWith('.spotifycdn.com') ||
    host.endsWith('.archive.org') ||
    host.endsWith('.coverartarchive.org') ||
    host.endsWith('.mzstatic.com') ||
    host.endsWith('.googleusercontent.com')
  );
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return -1;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function isDisallowedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().toLowerCase();
  if (!cleaned) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1)
  if (cleaned.startsWith('::ffff:')) {
    const v4 = cleaned.slice(7);
    if (net.isIPv4(v4)) {
      return isDisallowedIp(v4);
    }
  }

  if (net.isIPv4(cleaned)) {
    const val = ipv4ToInt(cleaned);
    if (val < 0) return true;
    const first = (val >>> 24) & 0xff;
    const second = (val >>> 16) & 0xff;

    if (first === 0) return true; // 0.0.0.0/8
    if (first === 10) return true; // 10.0.0.0/8 private
    if (first === 127) return true; // 127.0.0.0/8 loopback
    if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 private
    if (first === 192 && second === 168) return true; // 192.168.0.0/16 private
    if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
    if (first >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // fc00::/7 ULA
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (cleaned.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

function isPrivateOrInternalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }
  if (!net.isIP(host) && !host.includes('.')) {
    return true;
  }
  return false;
}

export function validateSafeImageUrl(
  rawUrl: string,
  options: { allowPublicHttps?: boolean } = {}
): { ok: true; url: URL } | { ok: false; status: number; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1500) {
    return { ok: false, status: 400, reason: 'Missing or invalid url' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, status: 400, reason: 'Invalid url' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, status: 403, reason: 'Only HTTPS image URLs are allowed' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, status: 403, reason: 'Credentials in URL are not allowed' };
  }
  if (isPrivateOrInternalHostname(parsed.hostname)) {
    return { ok: false, status: 403, reason: 'Internal hostnames are not allowed' };
  }
  if (net.isIP(parsed.hostname) && isDisallowedIp(parsed.hostname)) {
    return { ok: false, status: 403, reason: 'Private IP addresses are not allowed' };
  }
  if (!options.allowPublicHttps && !isAllowedImageHost(parsed.hostname)) {
    return { ok: false, status: 403, reason: 'Image host is not allowlisted' };
  }

  return { ok: true, url: parsed };
}

async function assertHostResolvesPublicIp(hostname: string): Promise<boolean> {
  if (net.isIP(hostname)) {
    return !isDisallowedIp(hostname);
  }
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isDisallowedIp(rec.address));
  } catch {
    return false;
  }
}

const PROXY_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function sniffImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (!buf || buf.length < 4) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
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
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // GIF87a / GIF89a
  if (buf.length >= 6) {
    const hdr = buf.subarray(0, 6).toString('ascii');
    if (hdr === 'GIF87a' || hdr === 'GIF89a') {
      return 'image/gif';
    }
  }
  // AVIF ISO BMFF: ....ftypavif / ....ftypavis
  if (
    buf.length >= 12 &&
    buf.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return 'image/avif';
    }
  }
  return null;
}

export async function fetchProxiedImage(
  rawUrl: string,
  options: { allowPublicHttps?: boolean } = {}
): Promise<
  | { ok: true; contentType: string; buffer: Buffer }
  | { ok: false; status: number; message: string }
> {
  const allowPublicHttps = Boolean(options.allowPublicHttps);
  const initial = validateSafeImageUrl(rawUrl, { allowPublicHttps });
  if (!initial.ok) {
    return { ok: false, status: initial.status, message: initial.reason };
  }

  try {
    let target = initial.url;
    let upstream: globalThis.Response | null = null;

    for (let hop = 0; hop < 4; hop++) {
      const check = validateSafeImageUrl(target.toString(), { allowPublicHttps });
      if (!check.ok) {
        return { ok: false, status: check.status, message: check.reason };
      }
      const publicIpOk = await assertHostResolvesPublicIp(target.hostname);
      if (!publicIpOk) {
        return { ok: false, status: 403, message: 'Host resolves to restricted network' };
      }

      const attempt = await fetch(target.toString(), {
        redirect: 'manual',
        headers: {
          'User-Agent': PROXY_BROWSER_USER_AGENT,
          Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(7000),
      });

      if (
        attempt.status >= 300 &&
        attempt.status < 400 &&
        attempt.headers.get('location')
      ) {
        target = new URL(attempt.headers.get('location')!, target);
        continue;
      }

      upstream = attempt;
      break;
    }

    if (!upstream || !upstream.ok) {
      return {
        ok: false,
        status: upstream?.status || 502,
        message: 'Upstream image fetch failed',
      };
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const mimeOnly = contentType.split(';')[0].trim();
    if (mimeOnly === 'image/svg+xml') {
      return { ok: false, status: 415, message: 'Unsupported media type' };
    }
    const allowsMagicSniff =
      !mimeOnly ||
      mimeOnly === 'application/octet-stream' ||
      mimeOnly === 'binary/octet-stream';
    if (!mimeOnly.startsWith('image/') && !allowsMagicSniff) {
      return { ok: false, status: 415, message: 'Unsupported media type' };
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length === 0) {
      return { ok: false, status: 502, message: 'Empty image payload' };
    }
    if (buf.length > 5 * 1024 * 1024) {
      return { ok: false, status: 413, message: 'Image exceeds 5 MB limit' };
    }

    let resolvedMime = mimeOnly;
    if (!resolvedMime.startsWith('image/')) {
      const sniffed = sniffImageMimeFromMagicBytes(buf);
      if (!sniffed) {
        return { ok: false, status: 415, message: 'Unsupported media type' };
      }
      resolvedMime = sniffed;
    }

    return { ok: true, contentType: resolvedMime, buffer: buf };
  } catch {
    return { ok: false, status: 502, message: 'Artwork proxy request failed' };
  }
}
