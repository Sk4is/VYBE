import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { and, desc, eq } from 'drizzle-orm';
import express, { type Express, type Request, type Response } from 'express';
import { getAuthenticatedUser, getReqAuthUser, requireAuth } from './auth.ts';
import {
  db,
  ensureDatabaseReady,
  episodeProgress,
  followedPodcasts,
  formatSafeDbError,
  podcastListeningEvents,
  savedEpisodes,
} from './db.ts';
import { isDisallowedIp } from './imageProxy.ts';
import { notifyReplayListeners } from './replay.ts';

export interface PodcastShowSummary {
  id: string;
  appleId?: string | null;
  feedUrl: string;
  title: string;
  publisher: string;
  description: string;
  artwork: string;
  categories: string[];
  language?: string | null;
  episodeCount: number | null;
  explicit?: boolean;
  externalUrl?: string | null;
}

export interface PodcastEpisode {
  id: string;
  podcastId: string;
  podcastTitle: string;
  publisher: string;
  feedUrl: string;
  guid: string;
  title: string;
  description: string;
  artwork: string;
  enclosureUrl: string;
  enclosureType?: string;
  durationSec: number;
  publishedAt: number | null;
  releaseDateIso?: string | null;
  categories?: string[];
  language?: string | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  explicit?: boolean;
  playable: boolean;
}

export interface PodcastEpisodeProgressPayload {
  episodeId: string;
  podcastId: string;
  podcastTitle: string;
  episodeTitle: string;
  artwork: string;
  enclosureUrl: string;
  feedUrl: string;
  positionSec: number;
  durationSec: number;
  completionPct: number;
  completed: boolean;
  lastPlayedAt: number;
}

const MAX_RSS_BYTES = 4 * 1024 * 1024;
const RSS_TIMEOUT_MS = 9000;
const ITUNES_TIMEOUT_MS = 7000;

interface CacheItem<T> {
  value: T;
  expiresAt: number;
}
const podcastMemoryCache = new Map<string, CacheItem<unknown>>();

function getMemCache<T>(key: string): T | null {
  const hit = podcastMemoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    podcastMemoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setMemCache<T>(key: string, value: T, ttlMs: number): void {
  if (podcastMemoryCache.size > 400) {
    const oldest = podcastMemoryCache.keys().next().value;
    if (oldest) podcastMemoryCache.delete(oldest);
  }
  podcastMemoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function sha1Hex(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex');
}

export function buildRssPodcastId(feedUrl: string): string {
  return `rss-${sha1Hex(feedUrl.trim()).slice(0, 16)}`;
}

export function buildEpisodeId(
  podcastId: string,
  guidOrUrlOrTitle: string
): string {
  return `pod-ep-${sha1Hex(`${podcastId}::${guidOrUrlOrTitle}`).slice(0, 20)}`;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeDayKey(raw: unknown, fallbackTs: number): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  const d = new Date(fallbackTs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function sanitizeHour(raw: unknown, fallbackTs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const h = Math.floor(raw);
    if (h >= 0 && h <= 23) return h;
  }
  return new Date(fallbackTs).getHours();
}

export function validateSafePublicFeedUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; reason: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2000) {
    return { ok: false, reason: 'Feed URL is missing or too long.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Only HTTP/HTTPS URLs are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URL credentials are not allowed.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Local or internal hostnames are not allowed.' };
  }
  if (net.isIP(host) && isDisallowedIp(host)) {
    return { ok: false, reason: 'Private IP addresses are not allowed.' };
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

export async function safeFetchPublicText(
  rawUrl: string,
  options: { maxBytes?: number; timeoutMs?: number; accept?: string } = {}
): Promise<
  | { ok: true; finalUrl: string; text: string; contentType: string }
  | { ok: false; status: number; reason: string }
> {
  const maxBytes = options.maxBytes ?? MAX_RSS_BYTES;
  const timeoutMs = options.timeoutMs ?? RSS_TIMEOUT_MS;
  const initial = validateSafePublicFeedUrl(rawUrl);
  if (!initial.ok) {
    return { ok: false, status: 400, reason: initial.reason };
  }

  try {
    let target = initial.url;
    let upstream: globalThis.Response | null = null;

    for (let hop = 0; hop < 4; hop += 1) {
      const check = validateSafePublicFeedUrl(target.toString());
      if (!check.ok) {
        return { ok: false, status: 403, reason: check.reason };
      }
      const publicOk = await assertHostResolvesPublicIp(target.hostname);
      if (!publicOk) {
        return {
          ok: false,
          status: 403,
          reason: 'Host resolves to a restricted network.',
        };
      }

      const attempt = await fetch(target.toString(), {
        redirect: 'manual',
        headers: {
          'User-Agent': 'VYBE-Podcast-Client/1.0 (+https://vybe.audio)',
          Accept:
            options.accept ||
            'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        },
        signal: AbortSignal.timeout(timeoutMs),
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
        reason: `Upstream feed returned HTTP ${upstream?.status || 502}`,
      };
    }

    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        reason: 'Podcast feed exceeds allowed size limit.',
      };
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > maxBytes) {
      return {
        ok: false,
        status: 413,
        reason: 'Podcast feed exceeds allowed size limit.',
      };
    }

    return {
      ok: true,
      finalUrl: target.toString(),
      text: buf.toString('utf8'),
      contentType: (upstream.headers.get('content-type') || '').toLowerCase(),
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      reason:
        err instanceof Error ? err.message : 'Unable to fetch podcast feed.',
    };
  }
}

function decodeXmlEntities(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function stripHtmlAndWhitespace(raw: string, maxLen = 2000): string {
  const decoded = decodeXmlEntities(raw);
  const withoutTags = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return withoutTags
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function extractFirstTagText(xml: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      'i'
    );
    const m = xml.match(re);
    if (m && m[1]) {
      const cleaned = stripHtmlAndWhitespace(m[1], 4000);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

function extractTagAttr(
  xml: string,
  tagName: string,
  attrName: string
): string {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedAttr = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRe = new RegExp(`<${escapedTag}\\s+([^>]*?)\\/?>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(xml)) !== null) {
    const attrs = m[1] || '';
    const attrRe = new RegExp(
      `\\b${escapedAttr}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
      'i'
    );
    const a = attrs.match(attrRe);
    const val = (a?.[1] ?? a?.[2] ?? '').trim();
    if (val) return decodeXmlEntities(val);
  }
  return '';
}

function extractCategories(xml: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const itunesCatRe =
    /<itunes:category\s+[^>]*?text\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = itunesCatRe.exec(xml)) !== null) {
    const val = decodeXmlEntities((m[1] || m[2] || '').trim());
    if (val && !seen.has(val.toLowerCase())) {
      seen.add(val.toLowerCase());
      out.push(val);
    }
  }
  const plainCatRe = /<category(?:\s[^>]*)?>([^<]+)<\/category>/gi;
  while ((m = plainCatRe.exec(xml)) !== null) {
    const val = stripHtmlAndWhitespace(m[1], 60);
    if (val && !seen.has(val.toLowerCase())) {
      seen.add(val.toLowerCase());
      out.push(val);
    }
  }
  return out.slice(0, 6);
}

export function parseItunesDurationToSec(raw: string): number {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 0;
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? Math.min(86400, Math.round(n)) : 0;
  }
  const parts = trimmed.split(':').map((p) => Number(p.trim()));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return 0;
  if (parts.length === 3) {
    return Math.min(86400, Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]));
  }
  if (parts.length === 2) {
    return Math.min(86400, Math.round(parts[0] * 60 + parts[1]));
  }
  return 0;
}

function isAudioUrlCandidate(urlStr: string, typeAttr?: string): boolean {
  const typeLower = (typeAttr || '').toLowerCase();
  if (typeLower.startsWith('audio/')) return true;
  if (typeLower.startsWith('video/')) return false;
  const check = validateSafePublicFeedUrl(urlStr);
  if (!check.ok) return false;
  const pathname = check.url.pathname.toLowerCase();
  if (
    pathname.endsWith('.mp3') ||
    pathname.endsWith('.m4a') ||
    pathname.endsWith('.aac') ||
    pathname.endsWith('.ogg') ||
    pathname.endsWith('.opus') ||
    pathname.endsWith('.wav')
  ) {
    return true;
  }
  // Many podcast CDNs serve enclosure URLs with query tokens without explicit extension
  return Boolean(!typeLower || typeLower === 'application/octet-stream');
}

function extractEpisodeEnclosure(blockXml: string): {
  url: string;
  type: string;
} {
  const encTagRe = /<enclosure\s+([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = encTagRe.exec(blockXml)) !== null) {
    const attrs = m[1] || '';
    const urlMatch = attrs.match(/\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const url = decodeXmlEntities((urlMatch?.[1] || urlMatch?.[2] || '').trim());
    const type = (typeMatch?.[1] || typeMatch?.[2] || '').trim();
    if (url && validateSafePublicFeedUrl(url).ok && isAudioUrlCandidate(url, type)) {
      return { url, type: type || 'audio/mpeg' };
    }
  }

  // Atom <link rel="enclosure" href="..." type="..." />
  const linkRe = /<link\s+([^>]*?)\/?>/gi;
  while ((m = linkRe.exec(blockXml)) !== null) {
    const attrs = m[1] || '';
    const relMatch = attrs.match(/\brel\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const rel = (relMatch?.[1] || relMatch?.[2] || '').toLowerCase();
    if (rel !== 'enclosure') continue;
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const url = decodeXmlEntities((hrefMatch?.[1] || hrefMatch?.[2] || '').trim());
    const type = (typeMatch?.[1] || typeMatch?.[2] || '').trim();
    if (url && validateSafePublicFeedUrl(url).ok && isAudioUrlCandidate(url, type)) {
      return { url, type: type || 'audio/mpeg' };
    }
  }

  // Fallback <media:content url="..." type="..." />
  const mediaRe = /<media:content\s+([^>]*?)\/?>/gi;
  while ((m = mediaRe.exec(blockXml)) !== null) {
    const attrs = m[1] || '';
    const urlMatch = attrs.match(/\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const url = decodeXmlEntities((urlMatch?.[1] || urlMatch?.[2] || '').trim());
    const type = (typeMatch?.[1] || typeMatch?.[2] || '').trim();
    if (url && validateSafePublicFeedUrl(url).ok && isAudioUrlCandidate(url, type)) {
      return { url, type: type || 'audio/mpeg' };
    }
  }

  return { url: '', type: '' };
}

export function parsePodcastRssXml(
  xmlText: string,
  meta: {
    feedUrl: string;
    podcastId?: string;
    appleId?: string | null;
    fallbackTitle?: string;
    fallbackPublisher?: string;
    fallbackArtwork?: string;
    fallbackCategories?: string[];
  }
): { show: PodcastShowSummary; episodes: PodcastEpisode[] } {
  const safeXml = String(xmlText || '');
  const isAtom = /<feed[\s>]/i.test(safeXml) && !/<channel[\s>]/i.test(safeXml);
  const firstItemIdx = safeXml.search(isAtom ? /<entry[\s>]/i : /<item[\s>]/i);
  const headerXml = firstItemIdx > 0 ? safeXml.slice(0, firstItemIdx) : safeXml.slice(0, 20000);

  const podcastId = meta.podcastId || buildRssPodcastId(meta.feedUrl);
  const showTitle =
    extractFirstTagText(headerXml, ['title']) ||
    meta.fallbackTitle ||
    'Podcast';
  const publisher =
    extractFirstTagText(headerXml, [
      'itunes:author',
      'author',
      'dc:creator',
      'managingEditor',
    ]) ||
    meta.fallbackPublisher ||
    'Podcast Creator';
  const description =
    extractFirstTagText(headerXml, [
      'itunes:summary',
      'description',
      'subtitle',
      'itunes:subtitle',
    ]) || '';

  let showArtwork =
    extractTagAttr(headerXml, 'itunes:image', 'href') ||
    extractFirstTagText(headerXml, ['url']) ||
    meta.fallbackArtwork ||
    '';
  if (showArtwork && !validateSafePublicFeedUrl(showArtwork).ok) {
    showArtwork = meta.fallbackArtwork || '';
  }

  const language =
    extractFirstTagText(headerXml, ['language']) || null;
  const parsedCats = extractCategories(headerXml);
  const categories =
    parsedCats.length > 0 ? parsedCats : meta.fallbackCategories || [];
  const explicitText = extractFirstTagText(headerXml, ['itunes:explicit']).toLowerCase();
  const showExplicit = explicitText === 'yes' || explicitText === 'true';

  const blockRe = isAtom
    ? /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi
    : /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;

  const episodes: PodcastEpisode[] = [];
  let match: RegExpExecArray | null;
  let count = 0;

  while ((match = blockRe.exec(safeXml)) !== null && count < 150) {
    count += 1;
    const itemXml = match[1] || '';
    const title = extractFirstTagText(itemXml, ['title']) || `Episode ${count}`;
    const guid =
      extractFirstTagText(itemXml, ['guid', 'id']) || '';
    const enclosure = extractEpisodeEnclosure(itemXml);
    const descriptionEp = extractFirstTagText(itemXml, [
      'content:encoded',
      'itunes:summary',
      'description',
      'summary',
      'itunes:subtitle',
      'content',
    ]);
    const durationRaw = extractFirstTagText(itemXml, ['itunes:duration']);
    const durationSec = parseItunesDurationToSec(durationRaw);
    const pubRaw = extractFirstTagText(itemXml, [
      'pubDate',
      'published',
      'updated',
      'dc:date',
    ]);
    const parsedTime = pubRaw ? Date.parse(pubRaw) : Number.NaN;
    const publishedAt = Number.isFinite(parsedTime) ? parsedTime : null;
    const releaseDateIso = publishedAt
      ? new Date(publishedAt).toISOString().slice(0, 10)
      : null;

    let epArtwork =
      extractTagAttr(itemXml, 'itunes:image', 'href') ||
      extractTagAttr(itemXml, 'media:thumbnail', 'url') ||
      showArtwork;
    if (epArtwork && !validateSafePublicFeedUrl(epArtwork).ok) {
      epArtwork = showArtwork;
    }

    const epNumRaw = extractFirstTagText(itemXml, ['itunes:episode']);
    const seasonRaw = extractFirstTagText(itemXml, ['itunes:season']);
    const episodeNumber = /^\d+$/.test(epNumRaw) ? Number(epNumRaw) : null;
    const seasonNumber = /^\d+$/.test(seasonRaw) ? Number(seasonRaw) : null;
    const epExplicitText = extractFirstTagText(itemXml, ['itunes:explicit']).toLowerCase();
    const epExplicit = epExplicitText === 'yes' || epExplicitText === 'true';

    const stableIdentity = guid || enclosure.url || `${title}::${publishedAt || count}`;
    const episodeId = buildEpisodeId(podcastId, stableIdentity);

    episodes.push({
      id: episodeId,
      podcastId,
      podcastTitle: showTitle,
      publisher,
      feedUrl: meta.feedUrl,
      guid: guid || episodeId,
      title,
      description: descriptionEp,
      artwork: epArtwork,
      enclosureUrl: enclosure.url,
      enclosureType: enclosure.type || 'audio/mpeg',
      durationSec,
      publishedAt,
      releaseDateIso,
      categories,
      language,
      episodeNumber,
      seasonNumber,
      explicit: epExplicit,
      playable: Boolean(enclosure.url),
    });
  }

  return {
    show: {
      id: podcastId,
      appleId: meta.appleId || null,
      feedUrl: meta.feedUrl,
      title: showTitle,
      publisher,
      description,
      artwork: showArtwork,
      categories,
      language,
      episodeCount: episodes.length > 0 ? episodes.length : null,
      explicit: showExplicit,
      externalUrl: meta.feedUrl,
    },
    episodes,
  };
}

interface ItunesPodcastResult {
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl600?: string;
  artworkUrl160?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  genres?: string[];
  trackCount?: number;
  collectionExplicitness?: string;
  collectionViewUrl?: string;
  episodeUrl?: string;
  episodeFileExtension?: string;
  episodeContentType?: string;
  trackTimeMillis?: number;
  releaseDate?: string;
  description?: string;
  shortDescription?: string;
  episodeGuid?: string;
  country?: string;
}

function mapItunesShow(item: ItunesPodcastResult): PodcastShowSummary | null {
  if (!item.collectionId || !item.feedUrl) return null;
  const check = validateSafePublicFeedUrl(item.feedUrl);
  if (!check.ok) return null;
  const categories = Array.isArray(item.genres)
    ? item.genres.filter((g) => g && g.toLowerCase() !== 'podcasts').slice(0, 5)
    : item.primaryGenreName
      ? [item.primaryGenreName]
      : [];
  const artwork = item.artworkUrl600 || item.artworkUrl160 || item.artworkUrl100 || '';
  return {
    id: `apple-${item.collectionId}`,
    appleId: String(item.collectionId),
    feedUrl: item.feedUrl,
    title: sanitizeText(item.collectionName || item.trackName || 'Podcast', 180),
    publisher: sanitizeText(item.artistName || 'Podcast Creator', 160),
    description: '',
    artwork,
    categories,
    language: item.country || null,
    episodeCount:
      typeof item.trackCount === 'number' && Number.isFinite(item.trackCount)
        ? item.trackCount
        : null,
    explicit: item.collectionExplicitness === 'explicit',
    externalUrl: item.collectionViewUrl || null,
  };
}

function mapItunesEpisode(item: ItunesPodcastResult): PodcastEpisode | null {
  if (!item.collectionId || !item.trackName) return null;
  const feedUrl = item.feedUrl || '';
  const enclosureUrl = item.episodeUrl || '';
  if (!enclosureUrl || !validateSafePublicFeedUrl(enclosureUrl).ok) return null;
  const podcastId = `apple-${item.collectionId}`;
  const podcastTitle = sanitizeText(item.collectionName || 'Podcast', 180);
  const guid = item.episodeGuid || String(item.trackId || enclosureUrl);
  const publishedMs = item.releaseDate ? Date.parse(item.releaseDate) : Number.NaN;
  const publishedAt = Number.isFinite(publishedMs) ? publishedMs : null;

  return {
    id: buildEpisodeId(podcastId, guid),
    podcastId,
    podcastTitle,
    publisher: sanitizeText(item.artistName || podcastTitle, 160),
    feedUrl,
    guid,
    title: sanitizeText(item.trackName, 200),
    description: stripHtmlAndWhitespace(
      item.description || item.shortDescription || '',
      1500
    ),
    artwork: item.artworkUrl600 || item.artworkUrl160 || item.artworkUrl100 || '',
    enclosureUrl,
    enclosureType: item.episodeContentType || 'audio/mpeg',
    durationSec:
      typeof item.trackTimeMillis === 'number' && Number.isFinite(item.trackTimeMillis)
        ? Math.round(item.trackTimeMillis / 1000)
        : 0,
    publishedAt,
    releaseDateIso: publishedAt
      ? new Date(publishedAt).toISOString().slice(0, 10)
      : null,
    categories: Array.isArray(item.genres) ? item.genres.slice(0, 4) : [],
    language: item.country || null,
    explicit: item.collectionExplicitness === 'explicit',
    playable: true,
  };
}

export async function searchApplePodcastsCatalog(
  query: string,
  options: { type?: 'all' | 'shows' | 'episodes'; limit?: number } = {}
): Promise<{
  query: string;
  shows: PodcastShowSummary[];
  episodes: PodcastEpisode[];
  source: string;
}> {
  const cleanQuery = sanitizeText(query, 140);
  const type = options.type || 'all';
  const limit = Math.max(1, Math.min(25, options.limit ?? 14));
  if (!cleanQuery) {
    return { query: '', shows: [], episodes: [], source: 'apple-podcasts' };
  }

  const cacheKey = `search:${type}:${limit}:${cleanQuery.toLowerCase()}`;
  const cached = getMemCache<{
    query: string;
    shows: PodcastShowSummary[];
    episodes: PodcastEpisode[];
    source: string;
  }>(cacheKey);
  if (cached) return cached;

  const fetchShows = async (): Promise<PodcastShowSummary[]> => {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('media', 'podcast');
    url.searchParams.set('entity', 'podcast');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('term', cleanQuery);
    const resp = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
      signal: AbortSignal.timeout(ITUNES_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { results?: ItunesPodcastResult[] };
    const mapped: PodcastShowSummary[] = [];
    for (const r of data.results || []) {
      const s = mapItunesShow(r);
      if (s) mapped.push(s);
    }
    return mapped;
  };

  const fetchEpisodes = async (): Promise<PodcastEpisode[]> => {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('media', 'podcast');
    url.searchParams.set('entity', 'podcastEpisode');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('term', cleanQuery);
    const resp = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
      signal: AbortSignal.timeout(ITUNES_TIMEOUT_MS),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { results?: ItunesPodcastResult[] };
    const mapped: PodcastEpisode[] = [];
    for (const r of data.results || []) {
      const ep = mapItunesEpisode(r);
      if (ep) mapped.push(ep);
    }
    return mapped;
  };

  const [shows, episodes] = await Promise.all([
    type === 'episodes' ? Promise.resolve([]) : fetchShows(),
    type === 'shows' ? Promise.resolve([]) : fetchEpisodes(),
  ]);

  const result = {
    query: cleanQuery,
    shows,
    episodes,
    source: 'apple-podcasts',
  };
  setMemCache(cacheKey, result, 5 * 60 * 1000);
  return result;
}

export async function lookupApplePodcastById(
  appleId: string
): Promise<PodcastShowSummary | null> {
  const cleanId = appleId.replace(/^apple-/, '').trim();
  if (!/^\d{4,18}$/.test(cleanId)) return null;
  const cacheKey = `apple-lookup:${cleanId}`;
  const cached = getMemCache<PodcastShowSummary>(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(cleanId)}&entity=podcast`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
      signal: AbortSignal.timeout(ITUNES_TIMEOUT_MS),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { results?: ItunesPodcastResult[] };
    const first = (data.results || []).find((r) => r.collectionId && r.feedUrl);
    if (!first) return null;
    const show = mapItunesShow(first);
    if (show) setMemCache(cacheKey, show, 30 * 60 * 1000);
    return show;
  } catch {
    return null;
  }
}

export async function loadPodcastDetail(params: {
  podcastId?: string;
  feedUrl?: string;
}): Promise<{
  ok: true;
  show: PodcastShowSummary;
  episodes: PodcastEpisode[];
  feedUnavailableReason: string | null;
} | {
  ok: false;
  status: number;
  message: string;
}> {
  let podcastId = sanitizeText(params.podcastId, 160);
  let feedUrl = sanitizeText(params.feedUrl, 2000);
  let baseShow: PodcastShowSummary | null = null;

  if (podcastId.startsWith('apple-')) {
    baseShow = await lookupApplePodcastById(podcastId);
    if (baseShow && !feedUrl) {
      feedUrl = baseShow.feedUrl;
    }
  }

  if (!feedUrl) {
    return {
      ok: false,
      status: 404,
      message: 'Podcast feed URL could not be resolved.',
    };
  }

  const urlCheck = validateSafePublicFeedUrl(feedUrl);
  if (!urlCheck.ok) {
    return { ok: false, status: 400, message: urlCheck.reason };
  }

  if (!podcastId) {
    podcastId = buildRssPodcastId(feedUrl);
  }

  const cacheKey = `rss-detail:${podcastId}:${feedUrl}`;
  const cached = getMemCache<{
    show: PodcastShowSummary;
    episodes: PodcastEpisode[];
    feedUnavailableReason: string | null;
  }>(cacheKey);
  if (cached) {
    return { ok: true, ...cached };
  }

  const rssFetch = await safeFetchPublicText(feedUrl);
  if (!rssFetch.ok) {
    if (baseShow) {
      return {
        ok: true,
        show: baseShow,
        episodes: [],
        feedUnavailableReason: rssFetch.reason,
      };
    }
    return { ok: false, status: rssFetch.status, message: rssFetch.reason };
  }

  const parsed = parsePodcastRssXml(rssFetch.text, {
    feedUrl: rssFetch.finalUrl || feedUrl,
    podcastId,
    appleId: baseShow?.appleId || null,
    fallbackTitle: baseShow?.title,
    fallbackPublisher: baseShow?.publisher,
    fallbackArtwork: baseShow?.artwork,
    fallbackCategories: baseShow?.categories,
  });

  // Preserve higher-resolution Apple artwork & metadata when RSS lacks it
  const mergedShow: PodcastShowSummary = {
    ...parsed.show,
    appleId: baseShow?.appleId || parsed.show.appleId || null,
    artwork: baseShow?.artwork || parsed.show.artwork,
    categories:
      parsed.show.categories.length > 0
        ? parsed.show.categories
        : baseShow?.categories || [],
    episodeCount:
      parsed.episodes.length > 0
        ? parsed.episodes.length
        : baseShow?.episodeCount ?? null,
    externalUrl: baseShow?.externalUrl || parsed.show.externalUrl || null,
  };

  const payload = {
    show: mergedShow,
    episodes: parsed.episodes,
    feedUnavailableReason: null,
  };
  setMemCache(cacheKey, payload, 10 * 60 * 1000);
  return { ok: true, ...payload };
}

export async function getPodcastLibraryForUser(userId: string) {
  await ensureDatabaseReady();
  const [followedRows, savedRows, progressRows] = await Promise.all([
    db
      .select()
      .from(followedPodcasts)
      .where(eq(followedPodcasts.userId, userId))
      .orderBy(desc(followedPodcasts.followedAt)),
    db
      .select()
      .from(savedEpisodes)
      .where(eq(savedEpisodes.userId, userId))
      .orderBy(desc(savedEpisodes.savedAt)),
    db
      .select()
      .from(episodeProgress)
      .where(eq(episodeProgress.userId, userId))
      .orderBy(desc(episodeProgress.lastPlayedAt)),
  ]);

  const followed = followedRows.map((r) => {
    let categories: string[] = [];
    try {
      const parsed = JSON.parse(r.categoriesJson || '[]');
      if (Array.isArray(parsed)) categories = parsed.map(String);
    } catch {
      categories = [];
    }
    return {
      podcastId: r.podcastId,
      feedUrl: r.feedUrl,
      title: r.title,
      publisher: r.publisher,
      artwork: r.artwork,
      description: r.description,
      categories,
      language: r.language,
      episodeCount: r.episodeCount,
      followedAt: Number(r.followedAt || 0),
    };
  });

  const saved = savedRows.map((r) => ({
    episodeId: r.episodeId,
    podcastId: r.podcastId,
    podcastTitle: r.podcastTitle,
    publisher: r.publisher,
    feedUrl: r.feedUrl,
    title: r.title,
    description: r.description,
    artwork: r.artwork,
    enclosureUrl: r.enclosureUrl,
    durationSec: Number(r.durationSec || 0),
    publishedAt: r.publishedAt ? Number(r.publishedAt) : null,
    savedAt: Number(r.savedAt || 0),
  }));

  const allProgress: PodcastEpisodeProgressPayload[] = progressRows.map((r) => ({
    episodeId: r.episodeId,
    podcastId: r.podcastId,
    podcastTitle: r.podcastTitle,
    episodeTitle: r.episodeTitle,
    artwork: r.artwork,
    enclosureUrl: r.enclosureUrl,
    feedUrl: r.feedUrl,
    positionSec: Number(r.positionSec || 0),
    durationSec: Number(r.durationSec || 0),
    completionPct: Number(r.completionPct || 0),
    completed: Number(r.completed || 0) > 0,
    lastPlayedAt: Number(r.lastPlayedAt || 0),
  }));

  const continueListening = allProgress.filter(
    (p) => !p.completed && p.positionSec >= 5
  );

  return {
    followed,
    savedEpisodes: saved,
    continueListening,
    history: allProgress.slice(0, 60),
  };
}

export function registerPodcastRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean
): void {
  app.use('/api/podcasts', express.json({ limit: '64kb' }));

  app.get('/api/podcasts/search', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = sanitizeText(req.query.q, 140);
    const typeRaw = String(req.query.type || 'all');
    const type =
      typeRaw === 'shows' || typeRaw === 'episodes' ? typeRaw : 'all';
    const limit = Math.max(1, Math.min(25, Number(req.query.limit || 14) || 14));
    if (!q) {
      res.status(400).json({ error: 'INVALID_QUERY', message: 'Query q is required.' });
      return;
    }
    try {
      const results = await searchApplePodcastsCatalog(q, { type, limit });
      res.json(results);
    } catch (err) {
      console.error('[VYBE Podcasts] search error:', formatSafeDbError(err));
      res.status(502).json({
        error: 'PODCAST_SEARCH_FAILED',
        message: 'Could not reach the podcast catalog right now.',
      });
    }
  });

  app.get('/api/podcasts/show', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const podcastId = sanitizeText(req.query.podcastId, 160);
    const feedUrl = sanitizeText(req.query.feedUrl, 2000);

    try {
      await ensureDatabaseReady();
      const authUser = await getAuthenticatedUser(req);

      let resolvedFeedUrl = feedUrl;
      if (!resolvedFeedUrl && podcastId && authUser) {
        const existing = await db
          .select({ feedUrl: followedPodcasts.feedUrl })
          .from(followedPodcasts)
          .where(
            and(
              eq(followedPodcasts.userId, authUser.id),
              eq(followedPodcasts.podcastId, podcastId)
            )
          )
          .limit(1);
        if (existing[0]?.feedUrl) {
          resolvedFeedUrl = existing[0].feedUrl;
        }
      }

      const detail = await loadPodcastDetail({
        podcastId,
        feedUrl: resolvedFeedUrl,
      });

      if (!detail.ok) {
        res.status(detail.status).json({
          error: 'PODCAST_SHOW_ERROR',
          message: detail.message,
        });
        return;
      }

      let isFollowing = false;
      let savedEpisodeIds: string[] = [];
      const progressByEpisodeId: Record<string, PodcastEpisodeProgressPayload> = {};

      if (authUser) {
        const [fRows, sRows, pRows] = await Promise.all([
          db
            .select({ podcastId: followedPodcasts.podcastId })
            .from(followedPodcasts)
            .where(
              and(
                eq(followedPodcasts.userId, authUser.id),
                eq(followedPodcasts.podcastId, detail.show.id)
              )
            )
            .limit(1),
          db
            .select({ episodeId: savedEpisodes.episodeId })
            .from(savedEpisodes)
            .where(
              and(
                eq(savedEpisodes.userId, authUser.id),
                eq(savedEpisodes.podcastId, detail.show.id)
              )
            ),
          db
            .select()
            .from(episodeProgress)
            .where(
              and(
                eq(episodeProgress.userId, authUser.id),
                eq(episodeProgress.podcastId, detail.show.id)
              )
            ),
        ]);
        isFollowing = Boolean(fRows[0]);
        savedEpisodeIds = sRows.map((r) => r.episodeId);
        for (const r of pRows) {
          progressByEpisodeId[r.episodeId] = {
            episodeId: r.episodeId,
            podcastId: r.podcastId,
            podcastTitle: r.podcastTitle,
            episodeTitle: r.episodeTitle,
            artwork: r.artwork,
            enclosureUrl: r.enclosureUrl,
            feedUrl: r.feedUrl,
            positionSec: Number(r.positionSec || 0),
            durationSec: Number(r.durationSec || 0),
            completionPct: Number(r.completionPct || 0),
            completed: Number(r.completed || 0) > 0,
            lastPlayedAt: Number(r.lastPlayedAt || 0),
          };
        }
      }

      res.json({
        show: detail.show,
        episodes: detail.episodes,
        isFollowing,
        savedEpisodeIds,
        progressByEpisodeId,
        feedUnavailableReason: detail.feedUnavailableReason,
      });
    } catch (err) {
      console.error('[VYBE Podcasts] show error:', formatSafeDbError(err));
      res.status(500).json({
        error: 'PODCAST_SHOW_FAILED',
        message: 'Failed to load podcast details.',
      });
    }
  });

  app.post('/api/podcasts/by-rss', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const feedUrl = sanitizeText((req.body as { feedUrl?: unknown })?.feedUrl, 2000);
    const urlCheck = validateSafePublicFeedUrl(feedUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: 'INVALID_RSS_URL', message: urlCheck.reason });
      return;
    }
    const detail = await loadPodcastDetail({ feedUrl });
    if (!detail.ok) {
      res.status(detail.status).json({ error: 'RSS_FETCH_FAILED', message: detail.message });
      return;
    }
    res.json({
      show: detail.show,
      episodes: detail.episodes,
      feedUnavailableReason: detail.feedUnavailableReason,
    });
  });

  app.get('/api/podcasts/library', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = getReqAuthUser(req)!;
    try {
      const lib = await getPodcastLibraryForUser(authUser.id);
      res.json(lib);
    } catch (err) {
      console.error('[VYBE Podcasts] library error:', formatSafeDbError(err));
      res.status(500).json({
        error: 'DATABASE_ERROR',
        message: 'Failed to load podcast library.',
      });
    }
  });

  app.post('/api/podcasts/follow', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    const podcastId = sanitizeText(body.id ?? body.podcastId, 160);
    const feedUrl = sanitizeText(body.feedUrl, 2000);
    const title = sanitizeText(body.title, 200);
    if (!podcastId || !feedUrl || !title) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'podcastId, feedUrl, and title are required.',
      });
      return;
    }
    if (!validateSafePublicFeedUrl(feedUrl).ok) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Invalid feedUrl.',
      });
      return;
    }
    const publisher = sanitizeText(body.publisher, 160);
    const artwork = sanitizeText(body.artwork, 1000);
    const description = sanitizeText(body.description, 2000);
    const categories = Array.isArray(body.categories)
      ? body.categories.map((c) => sanitizeText(c, 60)).filter(Boolean).slice(0, 6)
      : [];
    const language = sanitizeText(body.language, 32) || null;
    const episodeCount =
      typeof body.episodeCount === 'number' && Number.isFinite(body.episodeCount)
        ? Math.max(0, Math.round(body.episodeCount))
        : null;
    const now = Date.now();

    try {
      await ensureDatabaseReady();
      await db
        .insert(followedPodcasts)
        .values({
          userId: authUser.id,
          podcastId,
          feedUrl,
          title,
          publisher,
          artwork,
          description,
          categoriesJson: JSON.stringify(categories),
          language,
          episodeCount,
          followedAt: now,
        })
        .onConflictDoUpdate({
          target: [followedPodcasts.userId, followedPodcasts.podcastId],
          set: {
            feedUrl,
            title,
            publisher,
            artwork,
            description,
            categoriesJson: JSON.stringify(categories),
            language,
            episodeCount,
          },
        });
      res.json({ ok: true, podcastId, followedAt: now });
    } catch (err) {
      console.error('[VYBE Podcasts] follow error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to follow podcast.' });
    }
  });

  app.delete(
    '/api/podcasts/follow/:podcastId',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const podcastId = sanitizeText(req.params.podcastId, 160);
      if (!podcastId) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'podcastId required.' });
        return;
      }
      try {
        await ensureDatabaseReady();
        await db
          .delete(followedPodcasts)
          .where(
            and(
              eq(followedPodcasts.userId, authUser.id),
              eq(followedPodcasts.podcastId, podcastId)
            )
          );
        res.json({ ok: true, podcastId });
      } catch (err) {
        console.error('[VYBE Podcasts] unfollow error:', formatSafeDbError(err));
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to unfollow podcast.' });
      }
    }
  );

  app.post('/api/podcasts/saved-episodes', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    const episodeId = sanitizeText(body.id ?? body.episodeId, 180);
    const podcastId = sanitizeText(body.podcastId, 160);
    const podcastTitle = sanitizeText(body.podcastTitle, 200);
    const title = sanitizeText(body.title, 220);
    const enclosureUrl = sanitizeText(body.enclosureUrl, 2000);
    const feedUrl = sanitizeText(body.feedUrl, 2000);
    if (!episodeId || !podcastId || !podcastTitle || !title || !enclosureUrl) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'episodeId, podcastId, podcastTitle, title, and enclosureUrl are required.',
      });
      return;
    }
    if (!validateSafePublicFeedUrl(enclosureUrl).ok) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid enclosureUrl.' });
      return;
    }
    const now = Date.now();
    try {
      await ensureDatabaseReady();
      await db
        .insert(savedEpisodes)
        .values({
          userId: authUser.id,
          episodeId,
          podcastId,
          podcastTitle,
          publisher: sanitizeText(body.publisher, 160),
          feedUrl,
          title,
          description: sanitizeText(body.description, 2000),
          artwork: sanitizeText(body.artwork, 1000),
          enclosureUrl,
          durationSec:
            typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
              ? Math.max(0, Math.round(body.durationSec))
              : 0,
          publishedAt:
            typeof body.publishedAt === 'number' && Number.isFinite(body.publishedAt)
              ? Math.round(body.publishedAt)
              : null,
          savedAt: now,
        })
        .onConflictDoUpdate({
          target: [savedEpisodes.userId, savedEpisodes.episodeId],
          set: {
            title,
            artwork: sanitizeText(body.artwork, 1000),
            enclosureUrl,
            savedAt: now,
          },
        });
      res.json({ ok: true, episodeId, savedAt: now });
    } catch (err) {
      console.error('[VYBE Podcasts] save-episode error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to save episode.' });
    }
  });

  app.delete(
    '/api/podcasts/saved-episodes/:episodeId',
    requireAuth,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!assertAllowedPostOrigin(req)) {
        res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
        return;
      }
      const authUser = getReqAuthUser(req)!;
      const episodeId = sanitizeText(req.params.episodeId, 180);
      if (!episodeId) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'episodeId required.' });
        return;
      }
      try {
        await ensureDatabaseReady();
        await db
          .delete(savedEpisodes)
          .where(
            and(
              eq(savedEpisodes.userId, authUser.id),
              eq(savedEpisodes.episodeId, episodeId)
            )
          );
        res.json({ ok: true, episodeId });
      } catch (err) {
        console.error('[VYBE Podcasts] unsave-episode error:', formatSafeDbError(err));
        res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to unsave episode.' });
      }
    }
  );

  app.post('/api/podcasts/progress', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    const episodeId = sanitizeText(body.episodeId, 180);
    const podcastId = sanitizeText(body.podcastId, 160);
    const podcastTitle = sanitizeText(body.podcastTitle, 200);
    const episodeTitle = sanitizeText(body.episodeTitle, 220);
    if (!episodeId || !podcastId || !podcastTitle || !episodeTitle) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'episodeId, podcastId, podcastTitle, and episodeTitle are required.',
      });
      return;
    }

    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.max(0, Math.min(86400, Math.round(body.durationSec)))
        : 0;
    const positionSec =
      typeof body.positionSec === 'number' && Number.isFinite(body.positionSec)
        ? Math.max(0, Math.min(86400, Math.round(body.positionSec)))
        : 0;
    const pct =
      durationSec > 0
        ? Math.max(0, Math.min(100, Math.round((positionSec / durationSec) * 100)))
        : 0;
    const completed =
      body.completed === true || (durationSec > 30 && (pct >= 93 || durationSec - positionSec <= 15))
        ? 1
        : 0;
    const now = Date.now();

    try {
      await ensureDatabaseReady();
      await db
        .insert(episodeProgress)
        .values({
          userId: authUser.id,
          episodeId,
          podcastId,
          podcastTitle,
          episodeTitle,
          artwork: sanitizeText(body.artwork, 1000),
          enclosureUrl: sanitizeText(body.enclosureUrl, 2000),
          feedUrl: sanitizeText(body.feedUrl, 2000),
          positionSec,
          durationSec,
          completionPct: completed ? 100 : pct,
          completed,
          lastPlayedAt: now,
        })
        .onConflictDoUpdate({
          target: [episodeProgress.userId, episodeProgress.episodeId],
          set: {
            podcastTitle,
            episodeTitle,
            artwork: sanitizeText(body.artwork, 1000),
            enclosureUrl: sanitizeText(body.enclosureUrl, 2000),
            feedUrl: sanitizeText(body.feedUrl, 2000),
            positionSec,
            durationSec,
            completionPct: completed ? 100 : pct,
            completed,
            lastPlayedAt: now,
          },
        });
      res.json({
        ok: true,
        progress: {
          episodeId,
          podcastId,
          podcastTitle,
          episodeTitle,
          artwork: sanitizeText(body.artwork, 1000),
          enclosureUrl: sanitizeText(body.enclosureUrl, 2000),
          feedUrl: sanitizeText(body.feedUrl, 2000),
          positionSec,
          durationSec,
          completionPct: completed ? 100 : pct,
          completed: completed === 1,
          lastPlayedAt: now,
        },
      });
    } catch (err) {
      console.error('[VYBE Podcasts] progress error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to save episode progress.' });
    }
  });

  app.post('/api/podcasts/heartbeat', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    const sessionNonce = sanitizeText(body.sessionNonce, 128);
    const podcastId = sanitizeText(body.podcastId, 160);
    const podcastTitle = sanitizeText(body.podcastTitle, 200);
    const episodeId = sanitizeText(body.episodeId, 180);
    const episodeTitle = sanitizeText(body.episodeTitle, 220);
    if (!sessionNonce || sessionNonce.length < 8 || !podcastId || !podcastTitle || !episodeId || !episodeTitle) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Valid sessionNonce, podcastId, podcastTitle, episodeId, and episodeTitle are required.',
      });
      return;
    }

    const rawMs =
      typeof body.listenedMs === 'number' && Number.isFinite(body.listenedMs)
        ? Math.round(body.listenedMs)
        : 0;
    if (rawMs < 1000) {
      res.json({ ok: true, recorded: false, listenedMs: 0 });
      return;
    }
    const listenedMs = Math.min(65_000, rawMs);
    const now = Date.now();
    const endedAt =
      typeof body.endedAt === 'number' &&
      Number.isFinite(body.endedAt) &&
      body.endedAt > now - 7 * 86_400_000 &&
      body.endedAt <= now + 60_000
        ? Math.round(body.endedAt)
        : now;
    const startedAt =
      typeof body.startedAt === 'number' &&
      Number.isFinite(body.startedAt) &&
      body.startedAt <= endedAt
        ? Math.max(endedAt - listenedMs - 10_000, Math.round(body.startedAt))
        : endedAt - listenedMs;
    const dayKey = sanitizeDayKey(body.dayKey, endedAt);
    const hourOfDay = sanitizeHour(body.hourOfDay, endedAt);

    try {
      await ensureDatabaseReady();
      const inserted = await db
        .insert(podcastListeningEvents)
        .values({
          id: crypto.randomUUID(),
          userId: authUser.id,
          podcastId,
          podcastTitle,
          publisher: sanitizeText(body.publisher, 160),
          episodeId,
          episodeTitle,
          artwork: sanitizeText(body.artwork, 1000),
          listenedMs,
          episodeDurationMs:
            typeof body.episodeDurationMs === 'number' && Number.isFinite(body.episodeDurationMs)
              ? Math.max(0, Math.min(86_400_000, Math.round(body.episodeDurationMs)))
              : 0,
          startedAt,
          endedAt,
          dayKey,
          hourOfDay,
          sessionNonce,
          isNewPlay: body.isNewPlay === false ? 0 : 1,
        })
        .onConflictDoNothing({
          target: [podcastListeningEvents.userId, podcastListeningEvents.sessionNonce],
        })
        .returning({ id: podcastListeningEvents.id });

      if (!inserted[0]) {
        res.json({ ok: true, recorded: false, deduplicated: true, listenedMs: 0 });
        return;
      }

      notifyReplayListeners(authUser.id, {
        listenedMs,
        trackId: episodeId,
        endedAt,
        kind: 'podcast',
      });

      res.json({ ok: true, recorded: true, listenedMs });
    } catch (err) {
      console.error('[VYBE Podcasts] heartbeat error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to persist podcast heartbeat.' });
    }
  });
}
