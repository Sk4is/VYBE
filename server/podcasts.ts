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
  podcastVideoCache,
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
  youtubeChannelId?: string | null;
  youtubeChannelUrl?: string | null;
}

export type PodcastVideoSourceType =
  | 'rss-mp4'
  | 'rss-hls'
  | 'rss-mov'
  | 'spotify-embed'
  | 'youtube';

export interface PodcastVideoSource {
  id: string;
  type: PodcastVideoSourceType;
  url: string;
  mimeType?: string;
  label: string;
  title?: string;
  thumbnail?: string;
  providerName: string;
  videoId?: string;
  channelId?: string;
  publishedAt?: number | null;
  spotifyEpisodeUri?: string;
  externalUrl?: string;
  channelTitle?: string;
  verified: boolean;
  confidence: number;
  durationSec?: number;
  embeddable?: boolean;
  browserPlayableHint?: boolean;
}

export interface PodcastVideoResolutionResponse {
  episodeId: string;
  hasPlayableVideo: boolean;
  recommendedSourceId: string | null;
  selectionRequired: boolean;
  sources: PodcastVideoSource[];
  youtubeCandidates: PodcastVideoSource[];
  spotifyStatus:
    | 'matched'
    | 'audio-only'
    | 'unauthenticated'
    | 'unconfigured'
    | 'no-match'
    | 'error';
  youtubeStatus:
    | 'matched'
    | 'candidates'
    | 'api_key_missing'
    | 'no-match'
    | 'embed_restricted'
    | 'error';
  notice?: string | null;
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
  videoUrl?: string;
  videoType?: string;
  youtubeVideoId?: string;
  spotifyEpisodeUri?: string;
  videoSources?: PodcastVideoSource[];
  hasVideo?: boolean;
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
  updatedAt?: number;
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

function isHlsCandidate(urlStr: string, typeAttr?: string): boolean {
  const typeLower = (typeAttr || '').toLowerCase();
  if (
    typeLower.includes('application/vnd.apple.mpegurl') ||
    typeLower.includes('application/x-mpegurl')
  ) {
    return validateSafePublicFeedUrl(urlStr).ok;
  }
  const check = validateSafePublicFeedUrl(urlStr);
  if (!check.ok) return false;
  return check.url.pathname.toLowerCase().endsWith('.m3u8');
}

function classifyRssVideoCandidate(
  urlStr: string,
  typeAttr?: string
): {
  type: 'rss-mp4' | 'rss-hls' | 'rss-mov';
  mimeType: string;
  label: string;
  browserPlayableHint: boolean;
} | null {
  const check = validateSafePublicFeedUrl(urlStr);
  if (!check.ok) return null;
  const typeLower = (typeAttr || '').toLowerCase();
  const pathname = check.url.pathname.toLowerCase();

  if (typeLower.startsWith('audio/')) return null;

  if (isHlsCandidate(urlStr, typeLower)) {
    return {
      type: 'rss-hls',
      mimeType: typeLower || 'application/vnd.apple.mpegurl',
      label: 'HLS Stream (RSS)',
      browserPlayableHint: true,
    };
  }

  if (typeLower === 'video/quicktime' || pathname.endsWith('.mov')) {
    return {
      type: 'rss-mov',
      mimeType: typeLower || 'video/quicktime',
      label: 'Video MOV (RSS)',
      browserPlayableHint: false,
    };
  }

  if (
    typeLower.startsWith('video/') ||
    pathname.endsWith('.mp4') ||
    pathname.endsWith('.m4v') ||
    pathname.endsWith('.webm')
  ) {
    return {
      type: 'rss-mp4',
      mimeType:
        typeLower ||
        (pathname.endsWith('.webm') ? 'video/webm' : 'video/mp4'),
      label: 'Video RSS (MP4)',
      browserPlayableHint: true,
    };
  }

  return null;
}

function isAudioUrlCandidate(urlStr: string, typeAttr?: string): boolean {
  const typeLower = (typeAttr || '').toLowerCase();
  if (typeLower.startsWith('audio/')) return true;
  if (typeLower.startsWith('video/')) return false;
  if (
    typeLower.includes('application/vnd.apple.mpegurl') ||
    typeLower.includes('application/x-mpegurl')
  ) {
    return false;
  }
  const check = validateSafePublicFeedUrl(urlStr);
  if (!check.ok) return false;
  const pathname = check.url.pathname.toLowerCase();
  if (
    pathname.endsWith('.mp4') ||
    pathname.endsWith('.m4v') ||
    pathname.endsWith('.webm') ||
    pathname.endsWith('.mov') ||
    pathname.endsWith('.m3u8')
  ) {
    return false;
  }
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

function isVideoUrlCandidate(urlStr: string, typeAttr?: string): boolean {
  return classifyRssVideoCandidate(urlStr, typeAttr) !== null;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,26}$/;

export function extractSafeYoutubeId(rawInput: string): string | undefined {
  if (!rawInput) return undefined;
  const trimmed = rawInput.trim();
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;

  const urlCandidates = trimmed.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  for (const candidate of urlCandidates) {
    let parsed: URL;
    try {
      parsed = new URL(decodeXmlEntities(candidate));
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (YOUTUBE_ID_RE.test(id)) return id;
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v') || '';
      if (YOUTUBE_ID_RE.test(vParam)) return vParam;
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (
        segs.length >= 2 &&
        (segs[0] === 'embed' || segs[0] === 'shorts' || segs[0] === 'live') &&
        YOUTUBE_ID_RE.test(segs[1])
      ) {
        return segs[1];
      }
    }
  }
  return undefined;
}

export function extractYoutubeChannelRef(rawInput: string): {
  channelId: string | null;
  channelUrl: string | null;
} {
  if (!rawInput) return { channelId: null, channelUrl: null };
  const urlCandidates = rawInput.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
  for (const candidate of urlCandidates) {
    let parsed: URL;
    try {
      parsed = new URL(decodeXmlEntities(candidate));
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'youtube.com' && host !== 'm.youtube.com') continue;
    const segs = parsed.pathname.split('/').filter(Boolean);
    if (segs.length >= 2 && segs[0] === 'channel' && YOUTUBE_CHANNEL_ID_RE.test(segs[1])) {
      return {
        channelId: segs[1],
        channelUrl: `https://www.youtube.com/channel/${segs[1]}`,
      };
    }
    if (segs.length >= 1 && segs[0].startsWith('@') && segs[0].length > 2) {
      return {
        channelId: null,
        channelUrl: `https://www.youtube.com/${segs[0]}`,
      };
    }
  }
  return { channelId: null, channelUrl: null };
}

export function extractEpisodeEnclosure(blockXml: string): {
  url: string;
  type: string;
  videoUrl: string;
  videoType: string;
  youtubeVideoId?: string;
  videoSources: PodcastVideoSource[];
} {
  let audioUrl = '';
  let audioType = '';
  let videoUrl = '';
  let videoType = '';
  const videoSources: PodcastVideoSource[] = [];
  const seenVideoUrls = new Set<string>();

  const considerCandidate = (url: string, type: string, customLabel?: string) => {
    if (!url || !validateSafePublicFeedUrl(url).ok) return;
    if (!audioUrl && isAudioUrlCandidate(url, type)) {
      audioUrl = url;
      audioType = type || 'audio/mpeg';
    }
    const videoMeta = classifyRssVideoCandidate(url, type);
    if (videoMeta) {
      if (!videoUrl) {
        videoUrl = url;
        videoType = videoMeta.mimeType;
      }
      if (!seenVideoUrls.has(url)) {
        seenVideoUrls.add(url);
        videoSources.push({
          id: `rss-${sha1Hex(url).slice(0, 12)}`,
          type: videoMeta.type,
          url,
          mimeType: videoMeta.mimeType,
          label: customLabel || videoMeta.label,
          providerName: 'RSS Feed',
          verified: true,
          confidence: 1,
          embeddable: true,
          browserPlayableHint: videoMeta.browserPlayableHint,
        });
      }
    }
  };

  const encTagRe = /<enclosure\s+([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = encTagRe.exec(blockXml)) !== null) {
    const attrs = m[1] || '';
    const urlMatch = attrs.match(/\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const url = decodeXmlEntities((urlMatch?.[1] || urlMatch?.[2] || '').trim());
    const type = (typeMatch?.[1] || typeMatch?.[2] || '').trim();
    considerCandidate(url, type);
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
    considerCandidate(url, type);
  }

  // <media:content url="..." type="..." />
  const mediaRe = /<media:content\s+([^>]*?)\/?>/gi;
  while ((m = mediaRe.exec(blockXml)) !== null) {
    const attrs = m[1] || '';
    const urlMatch = attrs.match(/\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const url = decodeXmlEntities((urlMatch?.[1] || urlMatch?.[2] || '').trim());
    const type = (typeMatch?.[1] || typeMatch?.[2] || '').trim();
    considerCandidate(url, type);
  }

  // Podcasting 2.0 <podcast:alternateEnclosure type="..." title="..."> <podcast:source uri="..." contentType="..." />
  const altEncRe =
    /<podcast:alternateEnclosure\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/podcast:alternateEnclosure>)/gi;
  while ((m = altEncRe.exec(blockXml)) !== null) {
    const outerAttrs = m[1] || '';
    const innerXml = m[2] || '';
    const outerTypeMatch = outerAttrs.match(/\btype\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const outerTitleMatch = outerAttrs.match(/\btitle\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const outerUriMatch = outerAttrs.match(/\b(?:uri|url)\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const outerType = (outerTypeMatch?.[1] || outerTypeMatch?.[2] || '').trim();
    const outerLabel = decodeXmlEntities(
      (outerTitleMatch?.[1] || outerTitleMatch?.[2] || '').trim()
    );
    const outerUri = decodeXmlEntities(
      (outerUriMatch?.[1] || outerUriMatch?.[2] || '').trim()
    );
    if (outerUri) {
      considerCandidate(outerUri, outerType, outerLabel || undefined);
    }

    const srcTagRe = /<podcast:source\s+([^>]*?)\/?>/gi;
    let srcMatch: RegExpExecArray | null;
    while ((srcMatch = srcTagRe.exec(innerXml)) !== null) {
      const srcAttrs = srcMatch[1] || '';
      const uriMatch = srcAttrs.match(/\buri\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const contentTypeMatch = srcAttrs.match(
        /\bcontentType\s*=\s*(?:"([^"]+)"|'([^']+)')/i
      );
      const srcUri = decodeXmlEntities(
        (uriMatch?.[1] || uriMatch?.[2] || '').trim()
      );
      const srcType = (
        contentTypeMatch?.[1] ||
        contentTypeMatch?.[2] ||
        outerType ||
        ''
      ).trim();
      considerCandidate(srcUri, srcType, outerLabel || undefined);
    }
  }

  const ytIdFromTag = extractFirstTagText(blockXml, ['yt:videoId']);
  const ytFromPlayer = extractTagAttr(blockXml, 'media:player', 'url');
  const ytFromLinkTag = extractFirstTagText(blockXml, ['link']);
  const ytFromLinkAttr = extractTagAttr(blockXml, 'link', 'href');
  const ytFromBody = extractFirstTagText(blockXml, [
    'content:encoded',
    'itunes:summary',
    'description',
    'content',
  ]);

  const youtubeVideoId =
    extractSafeYoutubeId(ytIdFromTag) ||
    extractSafeYoutubeId(ytFromPlayer) ||
    extractSafeYoutubeId(ytFromLinkTag) ||
    extractSafeYoutubeId(ytFromLinkAttr) ||
    extractSafeYoutubeId(ytFromBody);

  if (youtubeVideoId) {
    const ytWatchUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
    if (!seenVideoUrls.has(ytWatchUrl)) {
      seenVideoUrls.add(ytWatchUrl);
      videoSources.push({
        id: `yt-${youtubeVideoId}`,
        type: 'youtube',
        url: ytWatchUrl,
        videoId: youtubeVideoId,
        externalUrl: ytWatchUrl,
        label: 'YouTube (RSS)',
        providerName: 'YouTube',
        verified: true,
        confidence: 0.98,
        embeddable: true,
      });
    }
  }

  // If a feed publishes video/mp4 or HLS only without separate audio, allow playing it smoothly
  if (!audioUrl && videoUrl) {
    audioUrl = videoUrl;
    audioType = videoType || 'video/mp4';
  }

  return {
    url: audioUrl,
    type: audioType,
    videoUrl,
    videoType,
    youtubeVideoId,
    videoSources,
  };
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

  const headerYoutube = extractYoutubeChannelRef(headerXml);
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

  while ((match = blockRe.exec(safeXml)) !== null && count < 1000) {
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

    const stableIdentity =
      guid ||
      enclosure.url ||
      enclosure.videoUrl ||
      enclosure.youtubeVideoId ||
      `${title}::${publishedAt || count}`;
    const episodeId = buildEpisodeId(podcastId, stableIdentity);
    const hasVideo = Boolean(
      enclosure.videoUrl ||
        enclosure.youtubeVideoId ||
        enclosure.videoSources.length > 0
    );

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
      playable: Boolean(enclosure.url || enclosure.videoUrl),
      ...(enclosure.videoUrl ? { videoUrl: enclosure.videoUrl } : {}),
      ...(enclosure.videoType ? { videoType: enclosure.videoType } : {}),
      ...(enclosure.youtubeVideoId
        ? { youtubeVideoId: enclosure.youtubeVideoId }
        : {}),
      ...(enclosure.videoSources.length > 0
        ? { videoSources: enclosure.videoSources }
        : {}),
      ...(hasVideo ? { hasVideo: true } : {}),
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
      youtubeChannelId: headerYoutube.channelId,
      youtubeChannelUrl: headerYoutube.channelUrl,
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

  const extLower = (item.episodeFileExtension || '').trim().toLowerCase();
  const inferredMime =
    item.episodeContentType ||
    (extLower === 'mp4' || extLower === 'm4v'
      ? 'video/mp4'
      : extLower === 'webm'
        ? 'video/webm'
        : extLower === 'mov'
          ? 'video/quicktime'
          : extLower === 'm3u8'
            ? 'application/vnd.apple.mpegurl'
            : '');
  const classifiedVideo = classifyRssVideoCandidate(enclosureUrl, inferredMime);
  const videoSources: PodcastVideoSource[] = classifiedVideo
    ? [
        {
          id: `rss-${sha1Hex(enclosureUrl).slice(0, 12)}`,
          type: classifiedVideo.type,
          url: enclosureUrl,
          mimeType: classifiedVideo.mimeType,
          label: classifiedVideo.label,
          providerName: 'RSS Feed',
          verified: true,
          confidence: 1,
          embeddable: true,
          browserPlayableHint: classifiedVideo.browserPlayableHint,
        },
      ]
    : [];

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
    enclosureType: item.episodeContentType || inferredMime || 'audio/mpeg',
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
    ...(classifiedVideo
      ? {
          videoUrl: enclosureUrl,
          videoType: classifiedVideo.mimeType,
          videoSources,
          hasVideo: true,
        }
      : {}),
  };
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scorePodcastQueryMatch(
  queryNorm: string,
  tokens: string[],
  fields: { title: string; secondary?: string; tertiary?: string }
): number {
  const titleNorm = normalizeSearchText(fields.title);
  const secondaryNorm = normalizeSearchText(fields.secondary || '');
  const tertiaryNorm = normalizeSearchText(fields.tertiary || '');
  let score = 0;

  if (titleNorm === queryNorm) score += 120;
  else if (titleNorm.startsWith(queryNorm)) score += 70;
  else if (titleNorm.includes(queryNorm)) score += 45;

  if (secondaryNorm && secondaryNorm.includes(queryNorm)) score += 28;
  if (tertiaryNorm && tertiaryNorm.includes(queryNorm)) score += 14;

  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (titleNorm.includes(tok)) score += 18;
    else if (secondaryNorm.includes(tok)) score += 10;
    else if (tertiaryNorm.includes(tok)) score += 5;
  }
  return score;
}

export async function searchApplePodcastsCatalog(
  query: string,
  options: {
    type?: 'all' | 'shows' | 'episodes';
    limit?: number;
    offset?: number;
  } = {}
): Promise<{
  query: string;
  shows: PodcastShowSummary[];
  episodes: PodcastEpisode[];
  hasMoreShows: boolean;
  hasMoreEpisodes: boolean;
  nextOffset: number | null;
  source: string;
}> {
  const cleanQuery = sanitizeText(query, 140);
  const type = options.type || 'all';
  const limit = Math.max(1, Math.min(25, options.limit ?? 14));
  const offset = Math.max(0, Math.min(160, Math.floor(options.offset ?? 0)));
  if (!cleanQuery) {
    return {
      query: '',
      shows: [],
      episodes: [],
      hasMoreShows: false,
      hasMoreEpisodes: false,
      nextOffset: null,
      source: 'apple-podcasts',
    };
  }

  const cacheKey = `search:${type}:${limit}:${offset}:${cleanQuery.toLowerCase()}`;
  const cached = getMemCache<{
    query: string;
    shows: PodcastShowSummary[];
    episodes: PodcastEpisode[];
    hasMoreShows: boolean;
    hasMoreEpisodes: boolean;
    nextOffset: number | null;
    source: string;
  }>(cacheKey);
  if (cached) return cached;

  const fetchWindowLimit = Math.min(200, offset + limit + 12);
  const normalizedQuery = normalizeSearchText(cleanQuery);
  const queryTokens = normalizedQuery.split(' ').filter(Boolean);

  const queryItunesEntity = async (
    term: string,
    entity: 'podcast' | 'podcastEpisode',
    reqLimit: number
  ): Promise<ItunesPodcastResult[]> => {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('media', 'podcast');
    url.searchParams.set('entity', entity);
    url.searchParams.set('limit', String(reqLimit));
    url.searchParams.set('term', term);
    const resp = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
      signal: AbortSignal.timeout(ITUNES_TIMEOUT_MS),
    });
    if (!resp.ok) {
      throw new Error(`Apple Podcasts catalog returned HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as { results?: ItunesPodcastResult[] };
    return Array.isArray(data.results) ? data.results : [];
  };

  const fetchShows = async (): Promise<PodcastShowSummary[]> => {
    let rawResults = await queryItunesEntity(cleanQuery, 'podcast', fetchWindowLimit);
    // Accent/punctuation-normalized fallback if raw query yields too few results
    if (
      rawResults.length < 3 &&
      normalizedQuery &&
      normalizedQuery !== cleanQuery.toLowerCase()
    ) {
      const alt = await queryItunesEntity(
        normalizedQuery,
        'podcast',
        fetchWindowLimit
      ).catch(() => []);
      rawResults = [...rawResults, ...alt];
    }
    // Single-token fallback for minor multi-word typos / long queries
    if (rawResults.length === 0 && queryTokens.length >= 2) {
      const longestToken = [...queryTokens].sort((a, b) => b.length - a.length)[0];
      if (longestToken && longestToken.length >= 3) {
        const alt = await queryItunesEntity(longestToken, 'podcast', 30).catch(
          () => []
        );
        rawResults = alt;
      }
    }

    const dedup = new Map<string, { item: PodcastShowSummary; score: number }>();
    for (const r of rawResults) {
      const s = mapItunesShow(r);
      if (!s) continue;
      if (dedup.has(s.id)) continue;
      const score = scorePodcastQueryMatch(normalizedQuery, queryTokens, {
        title: s.title,
        secondary: s.publisher,
        tertiary: s.categories.join(' '),
      });
      dedup.set(s.id, { item: s, score });
    }
    return Array.from(dedup.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  };

  const fetchEpisodes = async (): Promise<PodcastEpisode[]> => {
    let rawResults = await queryItunesEntity(
      cleanQuery,
      'podcastEpisode',
      fetchWindowLimit
    );
    if (
      rawResults.length < 3 &&
      normalizedQuery &&
      normalizedQuery !== cleanQuery.toLowerCase()
    ) {
      const alt = await queryItunesEntity(
        normalizedQuery,
        'podcastEpisode',
        fetchWindowLimit
      ).catch(() => []);
      rawResults = [...rawResults, ...alt];
    }
    if (rawResults.length === 0 && queryTokens.length >= 2) {
      const longestToken = [...queryTokens].sort((a, b) => b.length - a.length)[0];
      if (longestToken && longestToken.length >= 3) {
        const alt = await queryItunesEntity(
          longestToken,
          'podcastEpisode',
          30
        ).catch(() => []);
        rawResults = alt;
      }
    }

    const dedup = new Map<string, { item: PodcastEpisode; score: number }>();
    for (const r of rawResults) {
      const ep = mapItunesEpisode(r);
      if (!ep) continue;
      if (dedup.has(ep.id)) continue;
      const score = scorePodcastQueryMatch(normalizedQuery, queryTokens, {
        title: ep.title,
        secondary: `${ep.podcastTitle} ${ep.publisher}`,
        tertiary: `${(ep.categories || []).join(' ')} ${ep.description.slice(0, 300)}`,
      });
      dedup.set(ep.id, { item: ep, score });
    }
    return Array.from(dedup.values())
      .sort(
        (a, b) =>
          b.score - a.score || (b.item.publishedAt || 0) - (a.item.publishedAt || 0)
      )
      .map((entry) => entry.item);
  };

  const [showsSettled, episodesSettled] = await Promise.allSettled([
    type === 'episodes' ? Promise.resolve([] as PodcastShowSummary[]) : fetchShows(),
    type === 'shows' ? Promise.resolve([] as PodcastEpisode[]) : fetchEpisodes(),
  ]);

  const showsAll = showsSettled.status === 'fulfilled' ? showsSettled.value : [];
  const episodesAll =
    episodesSettled.status === 'fulfilled' ? episodesSettled.value : [];

  const showsNeeded = type !== 'episodes';
  const episodesNeeded = type !== 'shows';
  if (
    (!showsNeeded || showsSettled.status === 'rejected') &&
    (!episodesNeeded || episodesSettled.status === 'rejected')
  ) {
    const firstErr =
      showsSettled.status === 'rejected'
        ? showsSettled.reason
        : episodesSettled.status === 'rejected'
          ? episodesSettled.reason
          : new Error('Podcast search unavailable');
    throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
  }

  const pagedShows = showsAll.slice(offset, offset + limit);
  const pagedEpisodes = episodesAll.slice(offset, offset + limit);
  const hasMoreShows = showsAll.length > offset + limit;
  const hasMoreEpisodes = episodesAll.length > offset + limit;
  const nextOffset = hasMoreShows || hasMoreEpisodes ? offset + limit : null;

  const result = {
    query: cleanQuery,
    shows: pagedShows,
    episodes: pagedEpisodes,
    hasMoreShows,
    hasMoreEpisodes,
    nextOffset,
    source: 'apple-podcasts',
  };
  setMemCache(cacheKey, result, 5 * 60 * 1000);
  return result;
}

const DISCOVER_CATEGORY_TERMS: Record<string, { term: string; genreId?: string }> = {
  all: { term: 'podcast' },
  technology: { term: 'tecnologia technology', genreId: '1318' },
  comedy: { term: 'comedia comedy', genreId: '1303' },
  news: { term: 'noticias news', genreId: '1489' },
  science: { term: 'ciencia science', genreId: '1533' },
  history: { term: 'historia history', genreId: '1487' },
  society: { term: 'cultura sociedad', genreId: '1324' },
  business: { term: 'negocios emprendimiento', genreId: '1321' },
  'true-crime': { term: 'crimen true crime', genreId: '1488' },
};

export async function discoverPodcastsCatalog(options: {
  category?: string;
  limit?: number;
} = {}): Promise<{ category: string; shows: PodcastShowSummary[]; source: string }> {
  const cat = sanitizeText(options.category, 40).toLowerCase() || 'all';
  const cfg = DISCOVER_CATEGORY_TERMS[cat] || DISCOVER_CATEGORY_TERMS.all;
  const limit = Math.max(4, Math.min(24, options.limit ?? 16));
  const cacheKey = `discover:${cat}:${limit}`;
  const cached = getMemCache<{
    category: string;
    shows: PodcastShowSummary[];
    source: string;
  }>(cacheKey);
  if (cached) return cached;

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('media', 'podcast');
  url.searchParams.set('entity', 'podcast');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('term', cfg.term);
  if (cfg.genreId) {
    url.searchParams.set('genreId', cfg.genreId);
  }
  const resp = await fetch(url.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
    signal: AbortSignal.timeout(ITUNES_TIMEOUT_MS),
  });
  if (!resp.ok) {
    throw new Error(`Apple Podcasts discover returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { results?: ItunesPodcastResult[] };
  const dedup = new Map<string, PodcastShowSummary>();
  for (const r of data.results || []) {
    const s = mapItunesShow(r);
    if (s && !dedup.has(s.id)) dedup.set(s.id, s);
  }
  const result = {
    category: cat in DISCOVER_CATEGORY_TERMS ? cat : 'all',
    shows: Array.from(dedup.values()),
    source: 'apple-podcasts',
  };
  setMemCache(cacheKey, result, 15 * 60 * 1000);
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
    updatedAt: Number(r.updatedAt || r.lastPlayedAt || 0),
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

export function parseIso8601DurationSec(iso: string): number {
  const m = String(iso || '')
    .trim()
    .match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(s)) {
    return 0;
  }
  return Math.max(0, Math.min(86400, h * 3600 + min * 60 + s));
}

export function extractEpisodeNumberTokens(raw: string): string[] {
  const text = normalizeSearchText(raw);
  const out = new Set<string>();
  const patterns = [
    /(?:^|\s)(?:ep|eps|episode|episodio|cap|capitulo|num|no)\s*0*(\d{1,5})(?:\b|$)/g,
    /#\s*(?:podcast|ep|eps|episode|episodio|cap|capitulo|num|no)?\s*0*(\d{1,5})(?:\b|$)/g,
    /^0*(\d{1,5})(?:\s*[-:.])/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m[1]) out.add(String(Number(m[1])));
    }
  }
  const rawHashRe = /#\s*(?:podcast|ep|eps|episode|episodio|cap|capitulo)?\s*0*(\d{1,5})\b/gi;
  let hm: RegExpExecArray | null;
  while ((hm = rawHashRe.exec(raw)) !== null) {
    if (hm[1]) out.add(String(Number(hm[1])));
  }
  return Array.from(out);
}

const MATCH_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'podcast',
  'episode',
  'episodio',
  'ep',
  'show',
  'audio',
  'only',
  'live',
  'hq',
  'hd',
  'con',
  'los',
  'las',
  'del',
  'una',
  'uno',
  'por',
  'para',
  'que',
  'video',
  'official',
  'completo',
  'full',
  'de',
  'la',
  'el',
  'en',
]);

function significantTokens(raw: string): string[] {
  return normalizeSearchText(raw)
    .split(' ')
    .filter((t) => t.length >= 2 && !MATCH_STOPWORDS.has(t));
}

function tokenOverlapScore(aRaw: string, bRaw: string): number {
  const aNorm = normalizeSearchText(aRaw);
  const bNorm = normalizeSearchText(bRaw);
  if (!aNorm || !bNorm) return 0;
  if (aNorm === bNorm) return 1;
  if (bNorm.includes(aNorm) || aNorm.includes(bNorm)) return 0.9;
  const aToks = significantTokens(aRaw);
  const bToks = significantTokens(bRaw);
  if (aToks.length === 0 || bToks.length === 0) return 0;
  const bSet = new Set(bToks);
  const aSet = new Set(aToks);
  let hits = 0;
  for (const t of aSet) {
    if (bSet.has(t)) hits += 1;
  }
  const recall = hits / aSet.size;
  const precision = hits / bSet.size;
  return recall * 0.72 + precision * 0.28;
}

export function extractPodcastEpisodeMatchInfo(params: {
  podcastTitle: string;
  episodeTitle: string;
  publisher?: string;
  episodeNumber?: number | null;
}): {
  showClean: string;
  publisherClean: string;
  primaryEpisodeNumber: string | null;
  episodeCoreTitle: string;
  guestOrTopic: string;
  guestTokens: string[];
} {
  const showRaw = String(params.podcastTitle || '').trim();
  const publisherRaw = String(params.publisher || '').trim();
  const epRaw = String(params.episodeTitle || '').trim();

  const stripDecorations = (s: string) =>
    s
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
      .replace(/[«»"'“”‘’]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const showClean = stripDecorations(showRaw);
  const publisherClean = stripDecorations(publisherRaw);

  const epNumTokens = extractEpisodeNumberTokens(epRaw);
  const primaryEpisodeNumber =
    typeof params.episodeNumber === 'number' &&
    Number.isFinite(params.episodeNumber) &&
    params.episodeNumber > 0
      ? String(Math.round(params.episodeNumber))
      : epNumTokens[0] ?? null;

  // Strip redundant show-name prefix from RSS episode titles (e.g. "The Wild Project #395 - Bruno Sol...")
  let core = stripDecorations(epRaw);
  if (showClean) {
    const showNormWords = normalizeSearchText(showClean)
      .split(' ')
      .filter((w) => w.length >= 2);
    const coreNorm = normalizeSearchText(core);
    if (
      showNormWords.length > 0 &&
      coreNorm.startsWith(showNormWords.join(' '))
    ) {
      const escaped = showClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      core = core
        .replace(new RegExp(`^${escaped}(?:\\s*podcast)?\\s*[:\\-|–—]?\\s*`, 'i'), '')
        .trim();
    }
  }

  // Strip leading episode markers ("#395 -", "Episodio 395:", "Ep. 395 |")
  const coreWithoutNumPrefix = core
    .replace(
      /^(?:(?:ep\.?|episode|episodio|cap\.?|capitulo|num\.?|no\.?)\s*#?\s*\d{1,5}|#\s*\d{1,5}|\d{1,5})\s*(?:[-–—:|]\s*)?/i,
      ''
    )
    .replace(/\((?:audio|podcast|completo|full\s*episode)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract primary guest/topic from separators or "con/with"
  let guestOrTopic = '';
  const sepSplit = coreWithoutNumPrefix
    .split(/\s*(?:\||—|–| - |:|\bcon\b|\bwith\b|\bft\.?\b|\bfeat\.?\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sepSplit.length >= 2) {
    // Prefer the segment after "con/with" or first descriptive segment
    const conWithMatch = coreWithoutNumPrefix.match(
      /\b(?:con|with|ft\.?|feat\.?)\s+([^|:–—\-()]{3,60})/i
    );
    guestOrTopic = (conWithMatch?.[1] || sepSplit[0] || '').trim();
  } else {
    guestOrTopic = coreWithoutNumPrefix;
  }

  // Clean "& ..." trailing subtitles for compact guest matching (e.g., "Bruno Sol & Marc Vidal hablan..." -> "Bruno Sol")
  const primaryGuest = guestOrTopic
    .split(/\s*(?:&|,| y | e |\/)\s*/i)[0]
    .replace(/\b(hablan?|cuenta|confiesa|revela|sobre|about|the|el|la|los|las)\b[\s\S]*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 5)
    .join(' ');

  const guestTokens = significantTokens(primaryGuest || guestOrTopic)
    .filter((tok) => !/^\d+$/.test(tok) && tok !== primaryEpisodeNumber)
    .slice(0, 5);

  return {
    showClean,
    publisherClean,
    primaryEpisodeNumber,
    episodeCoreTitle: coreWithoutNumPrefix || core,
    guestOrTopic: primaryGuest || guestOrTopic,
    guestTokens,
  };
}

export function buildYoutubeSearchQueries(params: {
  podcastTitle: string;
  episodeTitle: string;
  publisher?: string;
  episodeNumber?: number | null;
}): {
  generalQueries: string[];
  channelQueries: string[];
} {
  const info = extractPodcastEpisodeMatchInfo(params);
  const general: string[] = [];
  const channel: string[] = [];
  const seenGeneral = new Set<string>();
  const seenChannel = new Set<string>();

  const pushUnique = (list: string[], seen: Set<string>, raw: string) => {
    const clean = raw
      .replace(/[#|–—:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 115);
    if (!clean || clean.length < 3) return;
    const key = normalizeSearchText(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(clean);
  };

  const showShort = info.showClean.replace(/\bpodcast\b/gi, '').replace(/\s+/g, ' ').trim() || info.showClean;
  const guestShort = info.guestOrTopic
    .split(' ')
    .filter(Boolean)
    .slice(0, 4)
    .join(' ');
  const epWordsShort = info.episodeCoreTitle
    .replace(/[#|–—:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 7)
    .join(' ');

  if (info.primaryEpisodeNumber) {
    if (guestShort && showShort) {
      pushUnique(general, seenGeneral, `${info.showClean} ${info.primaryEpisodeNumber} ${guestShort}`);
    }
    if (info.showClean) {
      pushUnique(general, seenGeneral, `${info.showClean} ${info.primaryEpisodeNumber}`);
    }
    if (guestShort && showShort) {
      pushUnique(general, seenGeneral, `${showShort} ${guestShort}`);
    }
    if (
      info.publisherClean &&
      normalizeSearchText(info.publisherClean) !== normalizeSearchText(info.showClean) &&
      normalizeSearchText(info.publisherClean) !== normalizeSearchText(showShort)
    ) {
      pushUnique(
        general,
        seenGeneral,
        `${info.publisherClean} episodio ${info.primaryEpisodeNumber}`
      );
    }
    if (epWordsShort && info.showClean) {
      pushUnique(
        general,
        seenGeneral,
        `${info.showClean} ${info.primaryEpisodeNumber} ${epWordsShort}`
      );
    }

    // Channel-scoped queries omit redundant show name
    if (guestShort) {
      pushUnique(channel, seenChannel, `${info.primaryEpisodeNumber} ${guestShort}`);
    }
    pushUnique(channel, seenChannel, info.primaryEpisodeNumber);
    if (epWordsShort) {
      pushUnique(channel, seenChannel, `${info.primaryEpisodeNumber} ${epWordsShort}`);
    }
    if (guestShort) {
      pushUnique(channel, seenChannel, guestShort);
    }
  } else {
    if (info.showClean && epWordsShort) {
      pushUnique(general, seenGeneral, `${info.showClean} ${epWordsShort}`);
    }
    if (showShort && guestShort) {
      pushUnique(general, seenGeneral, `${showShort} ${guestShort}`);
    }
    if (
      info.publisherClean &&
      guestShort &&
      normalizeSearchText(info.publisherClean) !== normalizeSearchText(info.showClean)
    ) {
      pushUnique(general, seenGeneral, `${info.publisherClean} ${guestShort}`);
    }
    if (epWordsShort) {
      pushUnique(channel, seenChannel, epWordsShort);
    }
    if (guestShort) {
      pushUnique(channel, seenChannel, guestShort);
    }
  }

  return {
    generalQueries: general.slice(0, 5),
    channelQueries: channel.slice(0, 4),
  };
}

export function scoreYoutubeEpisodeMatch(
  input: {
    episodeTitle: string;
    podcastTitle: string;
    publisher?: string;
    durationSec?: number;
    publishedAt?: number | null;
    episodeNumber?: number | null;
    officialChannelId?: string | null;
  },
  candidate: {
    videoTitle: string;
    channelTitle?: string;
    channelId?: string | null;
    description?: string;
    durationSec?: number;
    publishedAt?: number | null;
    embeddable?: boolean;
  }
): number {
  if (candidate.embeddable === false) return 0;

  const info = extractPodcastEpisodeMatchInfo({
    podcastTitle: input.podcastTitle,
    episodeTitle: input.episodeTitle,
    publisher: input.publisher,
    episodeNumber: input.episodeNumber,
  });

  const titleOverlap = Math.max(
    tokenOverlapScore(input.episodeTitle, candidate.videoTitle),
    info.episodeCoreTitle
      ? tokenOverlapScore(info.episodeCoreTitle, candidate.videoTitle) * 0.96
      : 0
  );

  const expectedNums = new Set<string>(
    extractEpisodeNumberTokens(input.episodeTitle)
  );
  if (
    typeof input.episodeNumber === 'number' &&
    Number.isFinite(input.episodeNumber) &&
    input.episodeNumber > 0
  ) {
    expectedNums.add(String(Math.round(input.episodeNumber)));
  }
  const candidateNums = extractEpisodeNumberTokens(candidate.videoTitle);
  const candNorm = normalizeSearchText(candidate.videoTitle);
  const bareNumMatched = Array.from(expectedNums).some((num) =>
    new RegExp(`(?:^|\\s)${num}(?:\\s|$)`).test(candNorm)
  );
  const numMatched =
    expectedNums.size > 0 &&
    (candidateNums.some((n) => expectedNums.has(n)) || bareNumMatched);

  if (expectedNums.size > 0 && candidateNums.length > 0 && !numMatched) {
    // Explicit episode number conflict (e.g. #68 vs #63) must never match
    return 0.15;
  }

  let score = titleOverlap * 0.46;

  const showTargets = `${candidate.channelTitle || ''} ${candidate.videoTitle} ${(
    candidate.description || ''
  ).slice(0, 280)}`;
  const channelMatchScore = Math.max(
    tokenOverlapScore(input.podcastTitle, candidate.channelTitle || ''),
    input.publisher
      ? tokenOverlapScore(input.publisher, candidate.channelTitle || '') * 0.94
      : 0
  );
  const showOverlap = Math.max(
    channelMatchScore,
    tokenOverlapScore(input.podcastTitle, showTargets) * 0.9,
    input.publisher ? tokenOverlapScore(input.publisher, showTargets) * 0.84 : 0
  );
  score += showOverlap * 0.24;

  const isOfficialChannel = Boolean(
    (input.officialChannelId &&
      candidate.channelId &&
      input.officialChannelId === candidate.channelId) ||
      channelMatchScore >= 0.7
  );
  if (isOfficialChannel) {
    score += 0.08;
  } else if (input.officialChannelId && candidate.channelId) {
    score -= 0.07;
  }

  // Guest name bonus when RSS title includes long clickbait after guest name
  const candAndDesc = normalizeSearchText(
    `${candidate.videoTitle} ${(candidate.description || '').slice(0, 200)}`
  );
  const guestHits = info.guestTokens.filter((tok) =>
    candAndDesc.includes(tok)
  ).length;
  const guestRatio =
    info.guestTokens.length > 0 ? guestHits / info.guestTokens.length : 0;
  if (guestRatio >= 0.6) {
    score += 0.09;
  }

  // Require substantive title/guest similarity unless official channel + exact episode number align
  if (
    titleOverlap < 0.2 &&
    guestRatio < 0.6 &&
    !(isOfficialChannel && numMatched)
  ) {
    return Math.min(0.32, Math.max(0, Number(score.toFixed(4))));
  }

  if (numMatched && (isOfficialChannel || showOverlap >= 0.3 || titleOverlap >= 0.45)) {
    score += 0.14;
  } else if (expectedNums.size > 0 && candidateNums.length === 0) {
    // Episode has an explicit number (#395) but candidate video has none (often a segment clip)
    score -= 0.12;
  }

  // Unrelated channel whose show name is absent from channel/title cannot match solely on generic words + duration
  if (!isOfficialChannel && showOverlap < 0.22 && titleOverlap < 0.55) {
    return Math.min(0.44, Math.max(0, Number(score.toFixed(4))));
  }

  // Duration proximity (strictly guards against clips/Shorts or shorter unrelated videos)
  const targetDur = Number(input.durationSec || 0);
  const candDur = Number(candidate.durationSec || 0);
  if (targetDur > 45 && candDur > 0) {
    const ratio = Math.max(targetDur, candDur) / Math.min(targetDur, candDur);
    const diff = Math.abs(targetDur - candDur);
    if (diff <= 30 || ratio <= 1.07) {
      score += 0.14;
    } else if (diff <= 150 || ratio <= 1.18) {
      score += 0.08;
    } else if (targetDur > 300 && candDur < targetDur * 0.45) {
      score -= 0.3;
    } else if (ratio >= 2.2) {
      score -= 0.24;
    }
  }

  // Publication date proximity
  if (
    typeof input.publishedAt === 'number' &&
    input.publishedAt > 0 &&
    typeof candidate.publishedAt === 'number' &&
    candidate.publishedAt > 0
  ) {
    const daysDiff =
      Math.abs(input.publishedAt - candidate.publishedAt) / 86_400_000;
    if (daysDiff <= 4) score += 0.08;
    else if (daysDiff <= 14) score += 0.04;
    else if (daysDiff > 365) score -= 0.08;
    else if (daysDiff > 180) score -= 0.04;
  }

  // Penalize highlight / clip / short re-uploads and static "audio only" uploads
  const candTitleLower = normalizeSearchText(candidate.videoTitle);
  const epTitleLower = normalizeSearchText(input.episodeTitle);
  if (
    (/\b(clip|clips|shorts|highlight|highlights|teaser|trailer|extracto|resumen|reel|reels)\b/.test(
      candTitleLower
    ) &&
      !/\b(clip|clips|shorts|highlight|highlights|teaser|trailer|extracto|resumen|reel|reels)\b/.test(
        epTitleLower
      )) ||
    (/\baudio only\b|\bsolo audio\b/.test(candTitleLower) &&
      !/\baudio only\b|\bsolo audio\b/.test(epTitleLower)) ||
    (candDur > 0 && candDur <= 95 && targetDur > 300)
  ) {
    score -= 0.24;
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

export function scoreSpotifyEpisodeMatch(
  input: {
    episodeTitle: string;
    podcastTitle: string;
    publisher?: string;
    durationSec?: number;
    publishedAt?: number | null;
  },
  candidate: {
    name: string;
    showName?: string;
    publisher?: string;
    durationMs?: number;
    releaseDate?: string | null;
  }
): number {
  let score = 0;
  const epOverlap = tokenOverlapScore(input.episodeTitle, candidate.name);
  score += epOverlap * 0.54;

  const showOverlap = Math.max(
    tokenOverlapScore(input.podcastTitle, candidate.showName || ''),
    input.publisher
      ? tokenOverlapScore(input.publisher, candidate.publisher || '') * 0.88
      : 0
  );
  score += showOverlap * 0.28;

  const targetDur = Number(input.durationSec || 0);
  const candDur = Math.round(Number(candidate.durationMs || 0) / 1000);
  if (targetDur > 45 && candDur > 0) {
    const ratio = Math.max(targetDur, candDur) / Math.min(targetDur, candDur);
    const diff = Math.abs(targetDur - candDur);
    if (diff <= 25 || ratio <= 1.07) score += 0.14;
    else if (diff <= 120 || ratio <= 1.2) score += 0.07;
    else if (ratio >= 2.2) score -= 0.24;
  }

  if (input.publishedAt && candidate.releaseDate) {
    const parsed = Date.parse(candidate.releaseDate);
    if (Number.isFinite(parsed)) {
      const daysDiff = Math.abs(input.publishedAt - parsed) / 86_400_000;
      if (daysDiff <= 4) score += 0.07;
      else if (daysDiff <= 14) score += 0.03;
    }
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

let cachedSpotifyClientCreds: { token: string; expiresAt: number } | null = null;

async function getSpotifyAppClientToken(): Promise<string | null> {
  const clientId = String(process.env.SPOTIFY_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.SPOTIFY_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;

  if (
    cachedSpotifyClientCreds &&
    Date.now() < cachedSpotifyClientCreds.expiresAt - 60_000
  ) {
    return cachedSpotifyClientCreds.token;
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString(
      'base64'
    );
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    cachedSpotifyClientCreds = {
      token: data.access_token,
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    return cachedSpotifyClientCreds.token;
  } catch {
    return null;
  }
}

interface SpotifyEpisodeSearchApiResponse {
  episodes?: {
    items?: Array<{
      id?: string;
      uri?: string;
      name?: string;
      duration_ms?: number;
      release_date?: string;
      external_urls?: { spotify?: string };
      show?: {
        id?: string;
        name?: string;
        publisher?: string;
      };
    }>;
  };
}

async function resolveSpotifyPodcastEpisode(params: {
  episodeTitle: string;
  podcastTitle: string;
  publisher?: string;
  durationSec?: number;
  publishedAt?: number | null;
  language?: string | null;
  userAccessToken?: string | null;
}): Promise<{
  status: PodcastVideoResolutionResponse['spotifyStatus'];
  source: PodcastVideoSource | null;
}> {
  // Spotify Web API (/v1/search?type=episode) and embed/episode iframes do not
  // expose or guarantee an accessible video stream (audio-only episodes render a
  // black frame with an audio widget and Follow button). Never report Spotify
  // audio matches as playable video sources.
  const userToken = params.userAccessToken?.trim() || null;
  const appToken = userToken ? null : await getSpotifyAppClientToken();
  const token = userToken || appToken;
  if (!token) {
    const hasClientId = Boolean(String(process.env.SPOTIFY_CLIENT_ID || '').trim());
    const hasSecret = Boolean(String(process.env.SPOTIFY_CLIENT_SECRET || '').trim());
    return {
      status: hasClientId && hasSecret ? 'error' : 'unauthenticated',
      source: null,
    };
  }

  const query = `${params.podcastTitle} ${params.episodeTitle}`.trim().slice(0, 140);
  if (!query) return { status: 'no-match', source: null };

  try {
    const url = new URL('https://api.spotify.com/v1/search');
    url.searchParams.set('q', query);
    url.searchParams.set('type', 'episode');
    url.searchParams.set('limit', '6');
    if (!userToken) {
      const market = String(params.language || '')
        .toLowerCase()
        .startsWith('es')
        ? 'ES'
        : 'US';
      url.searchParams.set('market', market);
    }

    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5500),
    });

    if (resp.status === 401 || resp.status === 403) {
      return { status: 'unauthenticated', source: null };
    }
    if (!resp.ok) {
      return { status: 'error', source: null };
    }

    const payload = (await resp.json()) as SpotifyEpisodeSearchApiResponse;
    const items = Array.isArray(payload.episodes?.items)
      ? payload.episodes!.items!
      : [];

    let bestScore = 0;
    for (const item of items) {
      if (!item || !item.id || !item.name) continue;
      const score = scoreSpotifyEpisodeMatch(
        {
          episodeTitle: params.episodeTitle,
          podcastTitle: params.podcastTitle,
          publisher: params.publisher,
          durationSec: params.durationSec,
          publishedAt: params.publishedAt,
        },
        {
          name: item.name,
          showName: item.show?.name || '',
          publisher: item.show?.publisher || '',
          durationMs: item.duration_ms || 0,
          releaseDate: item.release_date || null,
        }
      );
      if (score > bestScore) bestScore = score;
    }

    return {
      status: bestScore >= 0.62 ? 'audio-only' : 'no-match',
      source: null,
    };
  } catch {
    return { status: 'error', source: null };
  }
}

async function resolveYoutubeChannelIdFromHandleUrl(
  channelUrl: string | null | undefined,
  expectedShowTitle?: string
): Promise<{ channelId: string | null; channelTitle: string | null }> {
  if (!channelUrl || typeof channelUrl !== 'string') {
    return { channelId: null, channelTitle: null };
  }
  let parsed: URL;
  try {
    parsed = new URL(channelUrl.trim());
  } catch {
    return { channelId: null, channelTitle: null };
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'youtube.com' && host !== 'm.youtube.com') {
    return { channelId: null, channelTitle: null };
  }
  const segs = parsed.pathname.split('/').filter(Boolean);
  if (segs.length >= 2 && segs[0] === 'channel' && YOUTUBE_CHANNEL_ID_RE.test(segs[1])) {
    return { channelId: segs[1], channelTitle: null };
  }
  if (segs.length === 0 || !segs[0].startsWith('@')) {
    return { channelId: null, channelTitle: null };
  }

  const normalizedUrl = `https://www.youtube.com/${segs[0]}`;
  const cacheKey = `yt-handle:${normalizedUrl.toLowerCase()}`;
  const cached = getMemCache<{ channelId: string | null; channelTitle: string | null }>(
    cacheKey
  );
  if (cached) {
    if (
      cached.channelId &&
      expectedShowTitle &&
      cached.channelTitle &&
      tokenOverlapScore(expectedShowTitle, cached.channelTitle) < 0.45
    ) {
      return { channelId: null, channelTitle: null };
    }
    return cached;
  }

  const htmlRes = await safeFetchPublicText(normalizedUrl, {
    maxBytes: 900 * 1024,
    timeoutMs: 4500,
    accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
  });
  if (!htmlRes.ok) {
    setMemCache(cacheKey, { channelId: null, channelTitle: null }, 15 * 60 * 1000);
    return { channelId: null, channelTitle: null };
  }
  const metaMatch =
    htmlRes.text.match(/<meta\s+[^>]*itemprop=["']channelId["'][^>]*content=["'](UC[A-Za-z0-9_-]{20,26})["']/i) ||
    htmlRes.text.match(/https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{20,26})/i) ||
    htmlRes.text.match(/"(?:channelId|externalId)"\s*:\s*"(UC[A-Za-z0-9_-]{20,26})"/i);
  const rawTitleMatch = htmlRes.text.match(/<title>([^<]+)<\/title>/i);
  const channelTitle = rawTitleMatch?.[1]
    ? rawTitleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').trim()
    : null;
  const resolvedId =
    metaMatch && YOUTUBE_CHANNEL_ID_RE.test(metaMatch[1]) ? metaMatch[1] : null;
  const result = { channelId: resolvedId, channelTitle };
  setMemCache(
    cacheKey,
    result,
    resolvedId ? 24 * 60 * 60 * 1000 : 15 * 60 * 1000
  );
  if (
    resolvedId &&
    expectedShowTitle &&
    channelTitle &&
    tokenOverlapScore(expectedShowTitle, channelTitle) < 0.45
  ) {
    return { channelId: null, channelTitle: null };
  }
  return result;
}

async function verifyYoutubeVideoViaOembed(videoId: string): Promise<{
  ok: boolean;
  embedRestricted?: boolean;
  networkError?: boolean;
  title?: string;
  authorName?: string;
  thumbnailUrl?: string;
}> {
  if (!YOUTUBE_ID_RE.test(videoId)) return { ok: false, embedRestricted: true };
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const resp = await fetch(oembedUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'VYBE-Podcast-Client/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) {
      return {
        ok: false,
        embedRestricted: resp.status === 401 || resp.status === 403 || resp.status === 404,
      };
    }
    const data = (await resp.json().catch(() => null)) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    } | null;
    return {
      ok: true,
      title: data?.title,
      authorName: data?.author_name,
      thumbnailUrl:
        data?.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
  } catch {
    return { ok: false, networkError: true };
  }
}

function parseYoutubeLengthTextToSec(raw: string): number {
  const cleaned = String(raw || '').trim();
  if (!cleaned || /\b(?:live|en\s+vivo|directo)\b/i.test(cleaned)) return 0;
  const parts = cleaned.split(':').map((p) => Number(p.trim()));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return 0;
  }
  if (parts.length === 3) {
    return Math.min(86400, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return Math.min(86400, parts[0] * 60 + parts[1]);
}

function parseYoutubePublishedApproxMs(raw: string): number | null {
  const s = String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!s) return null;
  const numMatch = s.match(/(\d+)/);
  if (!numMatch) return null;
  const val = Number(numMatch[1]);
  if (!Number.isFinite(val) || val < 0) return null;
  let unitMs = 0;
  if (/\b(?:y|yr|yrs|year|years|a|ano|anos)\b/.test(s)) {
    unitMs = 365 * 86_400_000;
  } else if (/\b(?:mo|mos|month|months|mes|meses)\b/.test(s)) {
    unitMs = 30 * 86_400_000;
  } else if (/\b(?:w|wk|wks|week|weeks|sem|semana|semanas)\b/.test(s)) {
    unitMs = 7 * 86_400_000;
  } else if (/\b(?:d|day|days|dia|dias)\b/.test(s)) {
    unitMs = 86_400_000;
  } else if (/\b(?:h|hr|hrs|hour|hours|hora|horas)\b/.test(s)) {
    unitMs = 3_600_000;
  }
  return unitMs > 0 ? Date.now() - val * unitMs : null;
}

interface ParsedYoutubeSearchVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string | null;
  durationSec: number;
  publishedAt: number | null;
  thumbnail: string;
}

interface ParsedYoutubeSearchChannel {
  channelId: string;
  title: string;
  handleUrl: string | null;
}

function extractYoutubeInitialDataJson(html: string): unknown | null {
  const m =
    html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]+?\});\s*<\/script>/i) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]+?\});/i);
  if (!m?.[1]) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function parseYoutubeSearchHtml(
  html: string,
  fallbackChannel?: { id: string | null; title: string | null }
): {
  videos: ParsedYoutubeSearchVideo[];
  channels: ParsedYoutubeSearchChannel[];
} {
  const data = extractYoutubeInitialDataJson(html);
  const videos: ParsedYoutubeSearchVideo[] = [];
  const channels: ParsedYoutubeSearchChannel[] = [];
  if (!data || typeof data !== 'object') return { videos, channels };

  const seenVideoIds = new Set<string>();
  const seenChannelIds = new Set<string>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as Record<string, unknown>;
      const vid = typeof vr.videoId === 'string' ? vr.videoId : '';
      if (YOUTUBE_ID_RE.test(vid) && !seenVideoIds.has(vid)) {
        seenVideoIds.add(vid);
        const titleObj = vr.title as
          | { runs?: Array<{ text?: string }>; simpleText?: string }
          | undefined;
        const title =
          titleObj?.runs?.map((r) => r.text || '').join('') ||
          titleObj?.simpleText ||
          '';
        const ownerObj = (vr.ownerText || vr.shortBylineText) as
          | {
              runs?: Array<{
                text?: string;
                navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
              }>;
            }
          | undefined;
        const channelTitle =
          ownerObj?.runs?.[0]?.text || fallbackChannel?.title || '';
        const channelId =
          ownerObj?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
          fallbackChannel?.id ||
          null;
        const lengthObj = vr.lengthText as { simpleText?: string } | undefined;
        const pubObj = vr.publishedTimeText as { simpleText?: string } | undefined;
        const thumbs = (
          vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined
        )?.thumbnails;
        const rawThumb = thumbs?.[thumbs.length - 1]?.url || '';
        const thumbnail = rawThumb
          ? rawThumb.split('?')[0]
          : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

        videos.push({
          videoId: vid,
          title,
          channelTitle,
          channelId:
            channelId && YOUTUBE_CHANNEL_ID_RE.test(channelId) ? channelId : null,
          durationSec: parseYoutubeLengthTextToSec(lengthObj?.simpleText || ''),
          publishedAt: parseYoutubePublishedApproxMs(pubObj?.simpleText || ''),
          thumbnail,
        });
      }
    } else if (obj.channelRenderer && typeof obj.channelRenderer === 'object') {
      const cr = obj.channelRenderer as Record<string, unknown>;
      const cid = typeof cr.channelId === 'string' ? cr.channelId : '';
      if (YOUTUBE_CHANNEL_ID_RE.test(cid) && !seenChannelIds.has(cid)) {
        seenChannelIds.add(cid);
        const titleObj = cr.title as
          | { simpleText?: string; runs?: Array<{ text?: string }> }
          | undefined;
        const chTitle =
          titleObj?.simpleText ||
          titleObj?.runs?.map((r) => r.text || '').join('') ||
          '';
        const canonicalPath = (
          cr.navigationEndpoint as
            | { commandMetadata?: { webCommandMetadata?: { url?: string } } }
            | undefined
        )?.commandMetadata?.webCommandMetadata?.url;
        channels.push({
          channelId: cid,
          title: chTitle,
          handleUrl:
            canonicalPath && canonicalPath.startsWith('/@')
              ? `https://www.youtube.com${canonicalPath}`
              : null,
        });
      }
    }
    for (const v of Object.values(obj)) {
      if (videos.length >= 12 && channels.length >= 4) break;
      walk(v);
    }
  };

  walk(data);
  return { videos, channels };
}

function buildHandleCandidates(podcastTitle: string, publisher?: string): string[] {
  const handles = new Set<string>();
  const addCompact = (raw: string) => {
    const cleaned = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .trim();
    if (!cleaned) return;
    const joined = cleaned.replace(/\s+/g, '');
    if (joined.length >= 3) handles.add(`@${joined}`);
    const withoutPodcast = cleaned.replace(/\bpodcast\b/gi, '').replace(/\s+/g, '').trim();
    if (withoutPodcast.length >= 3) {
      handles.add(`@${withoutPodcast}Podcast`);
      handles.add(`@${withoutPodcast}`);
    }
  };
  addCompact(podcastTitle);
  if (publisher) addCompact(publisher);
  return Array.from(handles).slice(0, 4);
}

async function resolveOfficialYoutubeChannel(params: {
  podcastTitle: string;
  publisher?: string;
  youtubeChannelId?: string | null;
  apiKey?: string;
}): Promise<{ channelId: string | null; channelTitle: string | null }> {
  if (
    params.youtubeChannelId &&
    YOUTUBE_CHANNEL_ID_RE.test(params.youtubeChannelId)
  ) {
    return {
      channelId: params.youtubeChannelId,
      channelTitle: params.podcastTitle || params.publisher || null,
    };
  }

  const cacheKey = `yt-official-ch:${normalizeSearchText(
    `${params.podcastTitle}::${params.publisher || ''}`
  )}`;
  const cached = getMemCache<{
    channelId: string | null;
    channelTitle: string | null;
  }>(cacheKey);
  if (cached) return cached;

  const expected = params.podcastTitle || params.publisher || '';

  if (params.apiKey) {
    try {
      const chUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      chUrl.searchParams.set('part', 'snippet');
      chUrl.searchParams.set('type', 'channel');
      chUrl.searchParams.set('maxResults', '4');
      chUrl.searchParams.set('q', expected.slice(0, 90));
      chUrl.searchParams.set('key', params.apiKey);
      const resp = await fetch(chUrl.toString(), {
        signal: AbortSignal.timeout(4500),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          items?: Array<{
            id?: { channelId?: string };
            snippet?: { channelTitle?: string; title?: string };
          }>;
        };
        let best: { channelId: string; channelTitle: string; score: number } | null =
          null;
        for (const it of data.items || []) {
          const cid = it.id?.channelId || '';
          const title = it.snippet?.title || it.snippet?.channelTitle || '';
          if (!YOUTUBE_CHANNEL_ID_RE.test(cid) || !title) continue;
          const sc = Math.max(
            tokenOverlapScore(params.podcastTitle, title),
            params.publisher ? tokenOverlapScore(params.publisher, title) : 0
          );
          if (sc >= 0.58 && (!best || sc > best.score)) {
            best = { channelId: cid, channelTitle: title, score: sc };
          }
        }
        if (best) {
          const res = { channelId: best.channelId, channelTitle: best.channelTitle };
          setMemCache(cacheKey, res, 24 * 60 * 60 * 1000);
          return res;
        }
      }
    } catch {
      // Fall through to handle/public channel resolution
    }
  }

  // Try normalized @handle lookups first (fast & authoritative)
  for (const handle of buildHandleCandidates(params.podcastTitle, params.publisher)) {
    const resolved = await resolveYoutubeChannelIdFromHandleUrl(
      `https://www.youtube.com/${handle}`,
      expected
    );
    if (resolved.channelId) {
      setMemCache(cacheKey, resolved, 24 * 60 * 60 * 1000);
      return resolved;
    }
  }

  // Fallback: public YouTube channel search (sp=EgIQAg%3D%3D filters Channels)
  try {
    const chQuery = `${expected} podcast`.trim().slice(0, 100);
    const resp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(
        chQuery
      )}&sp=EgIQAg%253D%253D`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (resp.ok) {
      const html = await resp.text();
      const parsed = parseYoutubeSearchHtml(html);
      let best: { channelId: string; channelTitle: string; score: number } | null =
        null;
      for (const ch of parsed.channels) {
        const sc = Math.max(
          tokenOverlapScore(params.podcastTitle, ch.title),
          params.publisher ? tokenOverlapScore(params.publisher, ch.title) : 0
        );
        if (sc >= 0.62 && (!best || sc > best.score)) {
          best = { channelId: ch.channelId, channelTitle: ch.title, score: sc };
        }
      }
      if (best) {
        const res = { channelId: best.channelId, channelTitle: best.channelTitle };
        setMemCache(cacheKey, res, 24 * 60 * 60 * 1000);
        return res;
      }
    }
  } catch {
    // Non-fatal
  }

  const none = { channelId: null, channelTitle: null };
  setMemCache(cacheKey, none, 20 * 60 * 1000);
  return none;
}

function finalizeYoutubeCandidates(
  scored: PodcastVideoSource[],
  hadNonEmbeddableMatch: boolean
): {
  status: PodcastVideoResolutionResponse['youtubeStatus'];
  sources: PodcastVideoSource[];
  selectionRequired: boolean;
} {
  scored.sort((a, b) => b.confidence - a.confidence);
  const topFour = scored.slice(0, 4);

  if (topFour.length === 0) {
    return {
      status: hadNonEmbeddableMatch ? 'embed_restricted' : 'no-match',
      sources: [],
      selectionRequired: false,
    };
  }

  const top = topFour[0];
  const second = topFour[1];
  const isAmbiguous = Boolean(
    top.confidence < 0.72 ||
      (second &&
        second.confidence >= 0.56 &&
        top.confidence - second.confidence < 0.08)
  );

  return {
    status: isAmbiguous ? 'candidates' : 'matched',
    sources: topFour,
    selectionRequired: isAmbiguous,
  };
}

export async function resolveYoutubePodcastCandidates(params: {
  episodeTitle: string;
  podcastTitle: string;
  publisher?: string;
  durationSec?: number;
  publishedAt?: number | null;
  episodeNumber?: number | null;
  explicitYoutubeId?: string;
  youtubeChannelId?: string | null;
}): Promise<{
  status: PodcastVideoResolutionResponse['youtubeStatus'];
  sources: PodcastVideoSource[];
  selectionRequired: boolean;
}> {
  const apiKey = String(process.env.YOUTUBE_API_KEY || '').trim();

  // 1. Verify an explicit RSS YouTube ID first
  if (params.explicitYoutubeId && YOUTUBE_ID_RE.test(params.explicitYoutubeId)) {
    const videoId = params.explicitYoutubeId;
    if (apiKey) {
      try {
        const vUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        vUrl.searchParams.set('part', 'snippet,contentDetails,status');
        vUrl.searchParams.set('id', videoId);
        vUrl.searchParams.set('key', apiKey);
        const resp = await fetch(vUrl.toString(), {
          signal: AbortSignal.timeout(5500),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            items?: Array<{
              id?: string;
              snippet?: {
                title?: string;
                channelId?: string;
                channelTitle?: string;
                publishedAt?: string;
                thumbnails?: {
                  high?: { url?: string };
                  medium?: { url?: string };
                  default?: { url?: string };
                };
              };
              contentDetails?: { duration?: string };
              status?: { embeddable?: boolean; privacyStatus?: string };
            }>;
          };
          const item = data.items?.[0];
          const isPublic =
            !item?.status?.privacyStatus || item.status.privacyStatus === 'public';
          if (item && (item.status?.embeddable === false || !isPublic)) {
            return {
              status: 'embed_restricted',
              sources: [],
              selectionRequired: false,
            };
          }
          if (item) {
            const dur = parseIso8601DurationSec(item.contentDetails?.duration || '');
            const thumb =
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              item.snippet?.thumbnails?.default?.url ||
              `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
            const pubMs = item.snippet?.publishedAt
              ? Date.parse(item.snippet.publishedAt)
              : Number.NaN;
            return {
              status: 'matched',
              selectionRequired: false,
              sources: [
                {
                  id: `yt-${videoId}`,
                  type: 'youtube',
                  url: `https://www.youtube.com/watch?v=${videoId}`,
                  videoId,
                  channelId: item.snippet?.channelId || undefined,
                  externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
                  label: item.snippet?.title || 'YouTube (RSS)',
                  title: item.snippet?.title || params.episodeTitle,
                  thumbnail: thumb,
                  publishedAt: Number.isFinite(pubMs) ? pubMs : null,
                  providerName: 'YouTube',
                  channelTitle: item.snippet?.channelTitle || params.publisher || '',
                  verified: true,
                  confidence: 0.99,
                  durationSec: dur || undefined,
                  embeddable: true,
                },
              ],
            };
          }
        }
      } catch {
        // Fallback to oEmbed below
      }
    }

    const oembed = await verifyYoutubeVideoViaOembed(videoId);
    if (!oembed.ok) {
      if (oembed.networkError) {
        return {
          status: 'matched',
          selectionRequired: false,
          sources: [
            {
              id: `yt-${videoId}`,
              type: 'youtube',
              url: `https://www.youtube.com/watch?v=${videoId}`,
              videoId,
              externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
              label: params.episodeTitle || 'YouTube (RSS)',
              title: params.episodeTitle || 'YouTube (RSS)',
              thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              providerName: 'YouTube',
              channelTitle: params.publisher || '',
              verified: false,
              confidence: 0.9,
              embeddable: true,
            },
          ],
        };
      }
      return {
        status: 'embed_restricted',
        sources: [],
        selectionRequired: false,
      };
    }
    return {
      status: 'matched',
      selectionRequired: false,
      sources: [
        {
          id: `yt-${videoId}`,
          type: 'youtube',
          url: `https://www.youtube.com/watch?v=${videoId}`,
          videoId,
          externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
          label: oembed.title || 'YouTube (RSS)',
          title: oembed.title || params.episodeTitle,
          thumbnail:
            oembed.thumbnailUrl ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          providerName: 'YouTube',
          channelTitle: oembed.authorName || params.publisher || '',
          verified: true,
          confidence: 0.98,
          embeddable: true,
        },
      ],
    };
  }

  const officialCh = await resolveOfficialYoutubeChannel({
    podcastTitle: params.podcastTitle,
    publisher: params.publisher,
    youtubeChannelId: params.youtubeChannelId,
    apiKey: apiKey || undefined,
  });

  const { generalQueries, channelQueries } = buildYoutubeSearchQueries({
    podcastTitle: params.podcastTitle,
    episodeTitle: params.episodeTitle,
    publisher: params.publisher,
    episodeNumber: params.episodeNumber,
  });

  // 2. Official YouTube Data API v3 multi-query search + verification (when YOUTUBE_API_KEY is configured)
  let apiSucceeded = false;
  let apiTemporaryError = false;
  if (apiKey) {
    try {
      const candidateIds: string[] = [];
      const addId = (vid: string) => {
        if (YOUTUBE_ID_RE.test(vid) && !candidateIds.includes(vid)) {
          candidateIds.push(vid);
        }
      };

      // 2a. Prioritize official podcast channel search across top query variants
      if (officialCh.channelId) {
        for (const chQ of channelQueries.slice(0, 2)) {
          if (candidateIds.length >= 4) break;
          const chSearchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
          chSearchUrl.searchParams.set('part', 'snippet');
          chSearchUrl.searchParams.set('type', 'video');
          chSearchUrl.searchParams.set('channelId', officialCh.channelId);
          chSearchUrl.searchParams.set('videoEmbeddable', 'true');
          chSearchUrl.searchParams.set('maxResults', '6');
          chSearchUrl.searchParams.set('q', chQ);
          chSearchUrl.searchParams.set('key', apiKey);
          const chSearchResp = await fetch(chSearchUrl.toString(), {
            signal: AbortSignal.timeout(5500),
          });
          if (chSearchResp.ok) {
            apiSucceeded = true;
            const chData = (await chSearchResp.json()) as {
              items?: Array<{ id?: { videoId?: string } }>;
            };
            for (const it of chData.items || []) {
              if (it.id?.videoId) addId(it.id.videoId);
            }
          } else if (chSearchResp.status === 403 || chSearchResp.status === 429 || chSearchResp.status >= 500) {
            apiTemporaryError = true;
            break;
          }
        }
      }

      // 2b. General multi-query YouTube search when official channel had < 2 hits
      if (!apiTemporaryError && candidateIds.length < 2) {
        for (const genQ of generalQueries.slice(0, 3)) {
          if (candidateIds.length >= 5) break;
          const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
          searchUrl.searchParams.set('part', 'snippet');
          searchUrl.searchParams.set('type', 'video');
          searchUrl.searchParams.set('videoEmbeddable', 'true');
          searchUrl.searchParams.set('maxResults', '8');
          searchUrl.searchParams.set('q', genQ);
          searchUrl.searchParams.set('key', apiKey);
          const searchResp = await fetch(searchUrl.toString(), {
            signal: AbortSignal.timeout(6000),
          });
          if (searchResp.ok) {
            apiSucceeded = true;
            const searchData = (await searchResp.json()) as {
              items?: Array<{ id?: { videoId?: string } }>;
            };
            for (const it of searchData.items || []) {
              if (it.id?.videoId) addId(it.id.videoId);
            }
          } else if (searchResp.status === 403 || searchResp.status === 429 || searchResp.status >= 500) {
            apiTemporaryError = true;
            break;
          }
        }
      }

      if (apiSucceeded && candidateIds.length > 0) {
        const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        videosUrl.searchParams.set('part', 'snippet,contentDetails,status');
        videosUrl.searchParams.set('id', candidateIds.slice(0, 12).join(','));
        videosUrl.searchParams.set('key', apiKey);

        const videosResp = await fetch(videosUrl.toString(), {
          signal: AbortSignal.timeout(6000),
        });
        if (videosResp.ok) {
          const videosData = (await videosResp.json()) as {
            items?: Array<{
              id?: string;
              snippet?: {
                title?: string;
                channelId?: string;
                channelTitle?: string;
                description?: string;
                publishedAt?: string;
                thumbnails?: {
                  high?: { url?: string };
                  medium?: { url?: string };
                  default?: { url?: string };
                };
              };
              contentDetails?: { duration?: string };
              status?: { embeddable?: boolean; privacyStatus?: string };
            }>;
          };

          const scored: PodcastVideoSource[] = [];
          let hadNonEmbeddableMatch = false;

          for (const item of videosData.items || []) {
            const videoId = item.id || '';
            if (!YOUTUBE_ID_RE.test(videoId)) continue;
            const dur = parseIso8601DurationSec(item.contentDetails?.duration || '');
            const pubMs = item.snippet?.publishedAt
              ? Date.parse(item.snippet.publishedAt)
              : Number.NaN;
            const isPublic =
              !item.status?.privacyStatus || item.status.privacyStatus === 'public';
            const isEmbeddable = item.status?.embeddable !== false && isPublic;

            const score = scoreYoutubeEpisodeMatch(
              {
                episodeTitle: params.episodeTitle,
                podcastTitle: params.podcastTitle,
                publisher: params.publisher,
                durationSec: params.durationSec,
                publishedAt: params.publishedAt,
                episodeNumber: params.episodeNumber,
                officialChannelId: officialCh.channelId,
              },
              {
                videoTitle: item.snippet?.title || '',
                channelTitle: item.snippet?.channelTitle || '',
                channelId: item.snippet?.channelId || null,
                description: item.snippet?.description || '',
                durationSec: dur,
                publishedAt: Number.isFinite(pubMs) ? pubMs : null,
                embeddable: true,
              }
            );

            if (!isEmbeddable) {
              if (score >= 0.58) hadNonEmbeddableMatch = true;
              continue;
            }
            if (score >= 0.56) {
              const thumb =
                item.snippet?.thumbnails?.high?.url ||
                item.snippet?.thumbnails?.medium?.url ||
                item.snippet?.thumbnails?.default?.url ||
                `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
              scored.push({
                id: `yt-${videoId}`,
                type: 'youtube',
                url: `https://www.youtube.com/watch?v=${videoId}`,
                videoId,
                channelId: item.snippet?.channelId || undefined,
                externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
                label: item.snippet?.title || 'YouTube Video',
                title: item.snippet?.title || params.episodeTitle,
                thumbnail: thumb,
                publishedAt: Number.isFinite(pubMs) ? pubMs : null,
                providerName: 'YouTube',
                channelTitle: item.snippet?.channelTitle || '',
                verified: true,
                confidence: score,
                durationSec: dur || undefined,
                embeddable: true,
              });
            }
          }

          return finalizeYoutubeCandidates(scored, hadNonEmbeddableMatch);
        }
        apiTemporaryError = true;
      } else if (apiSucceeded && !apiTemporaryError) {
        return { status: 'no-match', sources: [], selectionRequired: false };
      }
    } catch {
      apiTemporaryError = true;
      // Fall through cleanly to official channel Atom feed / oEmbed-verified lookup
    }
  }

  // 3. Fallback when YOUTUBE_API_KEY is missing or API failed:
  //    (a) Official channel Atom feed (recent episodes), then
  //    (b) Multi-query official channel search + general YouTube lookup, every candidate verified via oEmbed!
  const fallbackScored: PodcastVideoSource[] = [];
  const seenFallbackIds = new Set<string>();
  let hadRestrictedCandidate = false;
  let fallbackFetchFailed = false;

  const pushFallbackCandidate = (cand: {
    videoId: string;
    title: string;
    channelTitle: string;
    channelId: string | null;
    durationSec: number;
    publishedAt: number | null;
    thumbnail: string;
    description?: string;
  }) => {
    if (!YOUTUBE_ID_RE.test(cand.videoId) || seenFallbackIds.has(cand.videoId)) return;
    const score = scoreYoutubeEpisodeMatch(
      {
        episodeTitle: params.episodeTitle,
        podcastTitle: params.podcastTitle,
        publisher: params.publisher,
        durationSec: params.durationSec,
        publishedAt: params.publishedAt,
        episodeNumber: params.episodeNumber,
        officialChannelId: officialCh.channelId,
      },
      {
        videoTitle: cand.title,
        channelTitle: cand.channelTitle,
        channelId: cand.channelId,
        description: cand.description || '',
        durationSec: cand.durationSec,
        publishedAt: cand.publishedAt,
        embeddable: true,
      }
    );
    if (score >= 0.56) {
      seenFallbackIds.add(cand.videoId);
      fallbackScored.push({
        id: `yt-${cand.videoId}`,
        type: 'youtube',
        url: `https://www.youtube.com/watch?v=${cand.videoId}`,
        videoId: cand.videoId,
        channelId: cand.channelId || undefined,
        externalUrl: `https://www.youtube.com/watch?v=${cand.videoId}`,
        label: cand.title,
        title: cand.title,
        thumbnail:
          cand.thumbnail || `https://i.ytimg.com/vi/${cand.videoId}/hqdefault.jpg`,
        publishedAt: cand.publishedAt,
        providerName: 'YouTube',
        channelTitle: cand.channelTitle || params.publisher || '',
        verified: false,
        confidence: score,
        durationSec: cand.durationSec || undefined,
        embeddable: true,
      });
    }
  };

  if (officialCh.channelId) {
    const channelFeed = await safeFetchPublicText(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${officialCh.channelId}`,
      { timeoutMs: 4500, maxBytes: 1024 * 1024 }
    );
    if (channelFeed.ok) {
      const parsedFeed = parsePodcastRssXml(channelFeed.text, {
        feedUrl: `https://www.youtube.com/feeds/videos.xml?channel_id=${officialCh.channelId}`,
        fallbackTitle: officialCh.channelTitle || params.podcastTitle,
        fallbackPublisher: params.publisher,
      });
      for (const ep of parsedFeed.episodes) {
        if (!ep.youtubeVideoId) continue;
        pushFallbackCandidate({
          videoId: ep.youtubeVideoId,
          title: ep.title,
          channelTitle: parsedFeed.show.title || officialCh.channelTitle || '',
          channelId: officialCh.channelId,
          durationSec: ep.durationSec || 0,
          publishedAt: ep.publishedAt,
          thumbnail:
            ep.artwork || `https://i.ytimg.com/vi/${ep.youtubeVideoId}/hqdefault.jpg`,
          description: ep.description,
        });
      }
    }

    // Channel-scoped multi-query search (discovers older or numbered full episodes beyond Atom clips)
    const expectedEpNum = extractPodcastEpisodeMatchInfo({
      podcastTitle: params.podcastTitle,
      episodeTitle: params.episodeTitle,
      publisher: params.publisher,
      episodeNumber: params.episodeNumber,
    }).primaryEpisodeNumber;
    const hasExactNumberedFallback =
      expectedEpNum !== null &&
      fallbackScored.some((item) => {
        const nums = extractEpisodeNumberTokens(item.title || '');
        const normT = normalizeSearchText(item.title || '');
        return (
          nums.includes(expectedEpNum) ||
          new RegExp(`(?:^|\\s)${expectedEpNum}(?:\\s|$)`).test(normT)
        );
      });

    if (fallbackScored.length === 0 || (expectedEpNum !== null && !hasExactNumberedFallback)) {
      for (const chQ of channelQueries.slice(0, 2)) {
        try {
          const resp = await fetch(
            `https://www.youtube.com/channel/${officialCh.channelId}/search?query=${encodeURIComponent(
              chQ
            )}`,
            {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
              },
              signal: AbortSignal.timeout(5500),
            }
          );
          if (resp.ok) {
            const parsed = parseYoutubeSearchHtml(await resp.text(), {
              id: officialCh.channelId,
              title: officialCh.channelTitle,
            });
            for (const v of parsed.videos) {
              pushFallbackCandidate(v);
            }
          } else {
            fallbackFetchFailed = true;
          }
        } catch {
          fallbackFetchFailed = true;
        }
      }
    }
  }

  // General YouTube multi-query search when official channel had no matches (or lacked numbered match)
  const expectedGenNum = extractPodcastEpisodeMatchInfo({
    podcastTitle: params.podcastTitle,
    episodeTitle: params.episodeTitle,
    publisher: params.publisher,
    episodeNumber: params.episodeNumber,
  }).primaryEpisodeNumber;
  const hasExactGenNumberedFallback =
    expectedGenNum !== null &&
    fallbackScored.some((item) => {
      const nums = extractEpisodeNumberTokens(item.title || '');
      const normT = normalizeSearchText(item.title || '');
      return (
        nums.includes(expectedGenNum) ||
        new RegExp(`(?:^|\\s)${expectedGenNum}(?:\\s|$)`).test(normT)
      );
    });
  if (fallbackScored.length === 0 || (expectedGenNum !== null && !hasExactGenNumberedFallback)) {
    for (const genQ of generalQueries.slice(0, 2)) {
      if (fallbackScored.length >= 2) break;
      try {
        const resp = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(genQ)}`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
              'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            },
            signal: AbortSignal.timeout(5500),
          }
        );
        if (resp.ok) {
          const parsed = parseYoutubeSearchHtml(await resp.text());
          for (const v of parsed.videos) {
            pushFallbackCandidate(v);
          }
        } else {
          fallbackFetchFailed = true;
        }
      } catch {
        fallbackFetchFailed = true;
      }
    }
  }

  fallbackScored.sort((a, b) => b.confidence - a.confidence);
  const verifiedTop: PodcastVideoSource[] = [];
  for (const cand of fallbackScored.slice(0, 4)) {
    if (!cand.videoId) continue;
    const oembed = await verifyYoutubeVideoViaOembed(cand.videoId);
    if (oembed.ok) {
      verifiedTop.push({
        ...cand,
        title: oembed.title || cand.title,
        label: oembed.title || cand.label,
        channelTitle: oembed.authorName || cand.channelTitle,
        thumbnail: cand.thumbnail || oembed.thumbnailUrl,
        verified: true,
        embeddable: true,
      });
    } else if (oembed.embedRestricted) {
      hadRestrictedCandidate = true;
    }
  }

  if (verifiedTop.length > 0) {
    return finalizeYoutubeCandidates(verifiedTop, hadRestrictedCandidate);
  }
  if (hadRestrictedCandidate) {
    return { status: 'embed_restricted', sources: [], selectionRequired: false };
  }
  if (apiTemporaryError || fallbackFetchFailed) {
    return { status: 'error', sources: [], selectionRequired: false };
  }

  return {
    status: apiKey ? 'no-match' : 'api_key_missing',
    sources: [],
    selectionRequired: false,
  };
}

const VIDEO_CACHE_POSITIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VIDEO_CACHE_NEGATIVE_TTL_MS = 24 * 60 * 60 * 1000;

export function buildPodcastVideoCacheKey(params: {
  episodeId: string;
  podcastTitle: string;
  episodeTitle: string;
  feedUrl?: string;
  directVideoUrl?: string;
  explicitYoutubeRaw?: string;
}): string {
  const sig = sha1Hex(
    `${params.podcastTitle}::${params.episodeTitle}::${params.feedUrl || ''}::${params.directVideoUrl || ''}::${params.explicitYoutubeRaw || ''}`
  ).slice(0, 14);
  return `resolve-video:${params.episodeId}:${sig}`;
}

export async function getCachedPodcastVideo(
  cacheKey: string
): Promise<PodcastVideoResolutionResponse | null> {
  try {
    await ensureDatabaseReady();
    const rows = await db
      .select()
      .from(podcastVideoCache)
      .where(eq(podcastVideoCache.cacheKey, cacheKey))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (Number(row.expiresAt || 0) <= Date.now()) {
      return null;
    }
    const parsed = JSON.parse(row.payloadJson) as PodcastVideoResolutionResponse;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...parsed,
      sources: Array.isArray(parsed.sources)
        ? parsed.sources.filter((s) => s.type !== 'spotify-embed')
        : [],
    };
  } catch {
    return null;
  }
}

export async function saveCachedPodcastVideo(params: {
  cacheKey: string;
  episodeId: string;
  podcastId?: string;
  podcastTitle?: string;
  episodeTitle?: string;
  payload: PodcastVideoResolutionResponse;
}): Promise<boolean> {
  const { payload } = params;
  // Never persist temporary infrastructure failures or missing API key as confirmed no-video
  const isConfirmedCacheable =
    payload.hasPlayableVideo ||
    payload.youtubeStatus === 'no-match' ||
    payload.youtubeStatus === 'embed_restricted';
  if (!isConfirmedCacheable) {
    return false;
  }

  const now = Date.now();
  const ttlMs = payload.hasPlayableVideo
    ? VIDEO_CACHE_POSITIVE_TTL_MS
    : VIDEO_CACHE_NEGATIVE_TTL_MS;
  const expiresAt = now + ttlMs;
  const primarySource =
    payload.sources.find((s) => s.id === payload.recommendedSourceId) ||
    payload.sources[0] ||
    null;

  try {
    await ensureDatabaseReady();
    await db
      .insert(podcastVideoCache)
      .values({
        cacheKey: params.cacheKey,
        episodeId: params.episodeId,
        podcastId: sanitizeText(params.podcastId, 160),
        podcastTitle: sanitizeText(params.podcastTitle, 200),
        episodeTitle: sanitizeText(params.episodeTitle, 240),
        status: payload.hasPlayableVideo
          ? payload.youtubeStatus === 'candidates'
            ? 'candidates'
            : 'matched'
          : payload.youtubeStatus || 'no-match',
        payloadJson: JSON.stringify(payload),
        matchedVideoId: primarySource?.videoId || null,
        sourceType: primarySource?.type || null,
        verifiedAt: now,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: [podcastVideoCache.cacheKey],
        set: {
          status: payload.hasPlayableVideo
            ? payload.youtubeStatus === 'candidates'
              ? 'candidates'
              : 'matched'
            : payload.youtubeStatus || 'no-match',
          payloadJson: JSON.stringify(payload),
          matchedVideoId: primarySource?.videoId || null,
          sourceType: primarySource?.type || null,
          verifiedAt: now,
          expiresAt,
        },
      });
    return true;
  } catch {
    return false;
  }
}

export function registerPodcastRoutes(
  app: Express,
  assertAllowedPostOrigin: (req: Request) => boolean,
  options: {
    getSpotifyAccessToken?: (req: Request) => Promise<string | null>;
  } = {}
): void {
  app.use('/api/podcasts', express.json({ limit: '64kb' }));

  app.get('/api/podcasts/search', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = sanitizeText(req.query.q, 140);
    const typeRaw = String(req.query.type || 'all');
    const type =
      typeRaw === 'shows' || typeRaw === 'episodes' ? typeRaw : 'all';
    const limit = Math.max(1, Math.min(25, Number(req.query.limit || 14) || 14));
    const offset = Math.max(0, Math.min(160, Number(req.query.offset || 0) || 0));
    if (!q) {
      res.status(400).json({ error: 'INVALID_QUERY', message: 'Query q is required.' });
      return;
    }
    try {
      const results = await searchApplePodcastsCatalog(q, { type, limit, offset });
      res.json(results);
    } catch (err) {
      console.error('[VYBE Podcasts] search error:', formatSafeDbError(err));
      res.status(502).json({
        error: 'PODCAST_SEARCH_FAILED',
        message: 'Could not reach the podcast catalog right now.',
      });
    }
  });

  app.get('/api/podcasts/discover', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const category = sanitizeText(req.query.category, 40) || 'all';
    const limit = Math.max(4, Math.min(24, Number(req.query.limit || 16) || 16));
    try {
      const data = await discoverPodcastsCatalog({ category, limit });
      res.json(data);
    } catch (err) {
      console.error('[VYBE Podcasts] discover error:', formatSafeDbError(err));
      res.status(502).json({
        error: 'PODCAST_DISCOVER_FAILED',
        message: 'Could not load podcast categories right now.',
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
            updatedAt: Number(r.updatedAt || r.lastPlayedAt || 0),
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
    const forceRestart = body.forceRestart === true;
    const now = Date.now();
    const rawClientUpdatedAt =
      typeof body.clientUpdatedAt === 'number' && Number.isFinite(body.clientUpdatedAt)
        ? Math.round(body.clientUpdatedAt)
        : now;
    const incomingUpdatedAt = Math.min(now + 15_000, Math.max(0, rawClientUpdatedAt));

    try {
      await ensureDatabaseReady();
      const existingRows = await db
        .select()
        .from(episodeProgress)
        .where(
          and(
            eq(episodeProgress.userId, authUser.id),
            eq(episodeProgress.episodeId, episodeId)
          )
        )
        .limit(1);
      const existing = existingRows[0];

      if (existing && !forceRestart) {
        const existingUpdatedAt = Number(existing.updatedAt || existing.lastPlayedAt || 0);
        if (incomingUpdatedAt < existingUpdatedAt) {
          res.json({
            ok: true,
            ignoredStale: true,
            progress: {
              episodeId: existing.episodeId,
              podcastId: existing.podcastId,
              podcastTitle: existing.podcastTitle,
              episodeTitle: existing.episodeTitle,
              artwork: existing.artwork,
              enclosureUrl: existing.enclosureUrl,
              feedUrl: existing.feedUrl,
              positionSec: Number(existing.positionSec || 0),
              durationSec: Number(existing.durationSec || 0),
              completionPct: Number(existing.completionPct || 0),
              completed: Number(existing.completed || 0) > 0,
              lastPlayedAt: Number(existing.lastPlayedAt || 0),
              updatedAt: existingUpdatedAt,
            },
          });
          return;
        }
        // Guard against transient 0-second reset during metadata loading
        if (
          positionSec <= 2 &&
          !completed &&
          Number(existing.positionSec || 0) > 5 &&
          durationSec === 0
        ) {
          res.json({
            ok: true,
            ignoredZeroReset: true,
            progress: {
              episodeId: existing.episodeId,
              podcastId: existing.podcastId,
              podcastTitle: existing.podcastTitle,
              episodeTitle: existing.episodeTitle,
              artwork: existing.artwork,
              enclosureUrl: existing.enclosureUrl,
              feedUrl: existing.feedUrl,
              positionSec: Number(existing.positionSec || 0),
              durationSec: Number(existing.durationSec || 0),
              completionPct: Number(existing.completionPct || 0),
              completed: Number(existing.completed || 0) > 0,
              lastPlayedAt: Number(existing.lastPlayedAt || 0),
              updatedAt: existingUpdatedAt,
            },
          });
          return;
        }
      }

      const effectiveDuration =
        durationSec > 0
          ? durationSec
          : existing
            ? Number(existing.durationSec || 0)
            : 0;
      const effectivePct =
        effectiveDuration > 0
          ? Math.max(0, Math.min(100, Math.round((positionSec / effectiveDuration) * 100)))
          : 0;
      const effectiveArtwork =
        sanitizeText(body.artwork, 1000) || existing?.artwork || '';
      const effectiveEnclosureUrl =
        sanitizeText(body.enclosureUrl, 2000) || existing?.enclosureUrl || '';
      const effectiveFeedUrl =
        sanitizeText(body.feedUrl, 2000) || existing?.feedUrl || '';

      await db
        .insert(episodeProgress)
        .values({
          userId: authUser.id,
          episodeId,
          podcastId,
          podcastTitle,
          episodeTitle,
          artwork: effectiveArtwork,
          enclosureUrl: effectiveEnclosureUrl,
          feedUrl: effectiveFeedUrl,
          positionSec,
          durationSec: effectiveDuration,
          completionPct: completed ? 100 : effectivePct,
          completed,
          lastPlayedAt: now,
          updatedAt: incomingUpdatedAt,
        })
        .onConflictDoUpdate({
          target: [episodeProgress.userId, episodeProgress.episodeId],
          set: {
            podcastTitle,
            episodeTitle,
            artwork: effectiveArtwork,
            enclosureUrl: effectiveEnclosureUrl,
            feedUrl: effectiveFeedUrl,
            positionSec,
            durationSec: effectiveDuration,
            completionPct: completed ? 100 : effectivePct,
            completed,
            lastPlayedAt: now,
            updatedAt: incomingUpdatedAt,
          },
        });
      res.json({
        ok: true,
        progress: {
          episodeId,
          podcastId,
          podcastTitle,
          episodeTitle,
          artwork: effectiveArtwork,
          enclosureUrl: effectiveEnclosureUrl,
          feedUrl: effectiveFeedUrl,
          positionSec,
          durationSec: effectiveDuration,
          completionPct: completed ? 100 : effectivePct,
          completed: completed === 1,
          lastPlayedAt: now,
          updatedAt: incomingUpdatedAt,
        },
      });
    } catch (err) {
      console.error('[VYBE Podcasts] progress error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to save episode progress.' });
    }
  });

  app.delete('/api/podcasts/history', requireAuth, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }
    const authUser = getReqAuthUser(req)!;
    try {
      await ensureDatabaseReady();
      await db
        .delete(episodeProgress)
        .where(eq(episodeProgress.userId, authUser.id));
      res.json({ ok: true });
    } catch (err) {
      console.error('[VYBE Podcasts] clear history error:', formatSafeDbError(err));
      res.status(500).json({ error: 'DATABASE_ERROR', message: 'Failed to clear podcast history.' });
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

  app.post('/api/podcasts/resolve-video', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!assertAllowedPostOrigin(req)) {
      res.status(403).json({ error: 'FORBIDDEN_ORIGIN', message: 'Invalid origin.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const episodeId = sanitizeText(body.episodeId, 180) || 'ep-unknown';
    const podcastId = sanitizeText(body.podcastId, 160);
    const podcastTitle = sanitizeText(body.podcastTitle, 200);
    const episodeTitle = sanitizeText(body.episodeTitle, 240);
    const publisher = sanitizeText(body.publisher, 180);
    const feedUrl = sanitizeText(body.feedUrl, 2000);
    const language = sanitizeText(body.language, 24) || null;
    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.max(0, Math.min(86400, Math.round(body.durationSec)))
        : 0;
    const publishedAt =
      typeof body.publishedAt === 'number' && Number.isFinite(body.publishedAt)
        ? Math.round(body.publishedAt)
        : null;
    const episodeNumber =
      typeof body.episodeNumber === 'number' && Number.isFinite(body.episodeNumber)
        ? Math.round(body.episodeNumber)
        : null;

    if (!episodeTitle && !podcastTitle) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'podcastTitle or episodeTitle is required.',
      });
      return;
    }

    let userSpotifyToken: string | null = null;
    if (options.getSpotifyAccessToken) {
      try {
        userSpotifyToken = await options.getSpotifyAccessToken(req);
      } catch {
        userSpotifyToken = null;
      }
    }

    const directVideoUrl = sanitizeText(body.videoUrl, 2000);
    const directVideoType = sanitizeText(body.videoType, 80);
    const explicitYoutubeRaw = sanitizeText(body.youtubeVideoId, 160);
    const spotifyEpisodeUriRaw = sanitizeText(body.spotifyEpisodeUri, 120);
    const forceRefresh = body.forceRefresh === true;
    const cacheKey = buildPodcastVideoCacheKey({
      episodeId,
      podcastTitle,
      episodeTitle,
      feedUrl,
      directVideoUrl,
      explicitYoutubeRaw,
    });

    if (!forceRefresh) {
      const memCached = getMemCache<PodcastVideoResolutionResponse>(cacheKey);
      if (memCached) {
        res.json(memCached);
        return;
      }

      const dbCached = await getCachedPodcastVideo(cacheKey);
      if (dbCached) {
        setMemCache(cacheKey, dbCached, 5 * 60 * 1000);
        res.json(dbCached);
        return;
      }
    }

    const collected: PodcastVideoSource[] = [];
    const seenIds = new Set<string>();
    const addSource = (src: PodcastVideoSource) => {
      if (!src || !src.url || seenIds.has(src.id)) return;
      if (src.type !== 'spotify-embed' && !validateSafePublicFeedUrl(src.url).ok) {
        return;
      }
      seenIds.add(src.id);
      collected.push(src);
    };

    const spUriMatch = spotifyEpisodeUriRaw.match(/^spotify:episode:([A-Za-z0-9]{15,30})$/);

    // 1. Existing RSS video sources passed from client metadata
    if (Array.isArray(body.videoSources)) {
      for (const raw of body.videoSources.slice(0, 8)) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const url = sanitizeText(item.url, 2000);
        const type = sanitizeText(item.type, 32) as PodcastVideoSourceType;
        if (!url || !type) continue;
        if (
          type === 'rss-mp4' ||
          type === 'rss-hls' ||
          type === 'rss-mov'
        ) {
          const classified = classifyRssVideoCandidate(
            url,
            sanitizeText(item.mimeType, 80)
          );
          if (classified) {
            addSource({
              id: sanitizeText(item.id, 64) || `rss-${sha1Hex(url).slice(0, 12)}`,
              type: classified.type,
              url,
              mimeType: classified.mimeType,
              label: sanitizeText(item.label, 80) || classified.label,
              providerName: 'RSS Feed',
              verified: true,
              confidence: 1,
              embeddable: true,
              browserPlayableHint: classified.browserPlayableHint,
            });
          }
        }
      }
    }

    if (directVideoUrl) {
      const classified = classifyRssVideoCandidate(directVideoUrl, directVideoType);
      if (classified) {
        addSource({
          id: `rss-${sha1Hex(directVideoUrl).slice(0, 12)}`,
          type: classified.type,
          url: directVideoUrl,
          mimeType: classified.mimeType,
          label: classified.label,
          providerName: 'RSS Feed',
          verified: true,
          confidence: 1,
          embeddable: true,
          browserPlayableHint: classified.browserPlayableHint,
        });
      }
    }

    // Check RSS feed detail if feedUrl is safe and no RSS video or YouTube channel ref is present yet
    let rssYoutubeChannelId: string | null = null;
    let rssYoutubeChannelUrl: string | null = null;
    let explicitYoutubeId = extractSafeYoutubeId(explicitYoutubeRaw);
    if (feedUrl && validateSafePublicFeedUrl(feedUrl).ok) {
      try {
        const detail = await loadPodcastDetail({ podcastId, feedUrl });
        if (detail.ok) {
          rssYoutubeChannelId = detail.show.youtubeChannelId || null;
          rssYoutubeChannelUrl = detail.show.youtubeChannelUrl || null;
          const matchedEp = detail.episodes.find(
            (e) =>
              e.id === episodeId ||
              normalizeSearchText(e.title) === normalizeSearchText(episodeTitle)
          );
          if (matchedEp) {
            if (!explicitYoutubeId && matchedEp.youtubeVideoId) {
              explicitYoutubeId = matchedEp.youtubeVideoId;
            }
            for (const s of matchedEp.videoSources || []) {
              if (s.type !== 'youtube') addSource(s);
            }
          }
        }
      } catch {
        // Non-fatal
      }
    }

    if (!rssYoutubeChannelId && rssYoutubeChannelUrl) {
      const resolved = await resolveYoutubeChannelIdFromHandleUrl(
        rssYoutubeChannelUrl
      );
      rssYoutubeChannelId = resolved.channelId;
    }

    // 2. Resolve YouTube & verify Spotify audio-only status in parallel.
    //    Spotify podcast search / embeds only guarantee audio playback unless verified
    //    otherwise, so we NEVER add spotify-embed as a video source.
    const hasClientSpotifyAudioUri = Boolean(spUriMatch);
    const [spotifyRes, youtubeRes] = await Promise.all([
      hasClientSpotifyAudioUri
        ? Promise.resolve<{
            status: PodcastVideoResolutionResponse['spotifyStatus'];
            source: PodcastVideoSource | null;
          }>({ status: 'audio-only', source: null })
        : resolveSpotifyPodcastEpisode({
            episodeTitle,
            podcastTitle,
            publisher,
            durationSec,
            publishedAt,
            language,
            userAccessToken: userSpotifyToken,
          }),
      resolveYoutubePodcastCandidates({
        episodeTitle,
        podcastTitle,
        publisher,
        durationSec,
        publishedAt,
        episodeNumber,
        explicitYoutubeId,
        youtubeChannelId: rssYoutubeChannelId,
      }),
    ]);

    for (const yt of youtubeRes.sources) {
      addSource(yt);
    }

    const hasDirectBrowserVideo = collected.some(
      (s) => s.type === 'rss-mp4' || s.type === 'rss-hls'
    );
    const selectionRequired =
      Boolean(youtubeRes.selectionRequired) && !hasDirectBrowserVideo;

    const preferred =
      collected.find((s) => s.type === 'rss-mp4') ||
      collected.find((s) => s.type === 'rss-hls') ||
      (!selectionRequired ? collected.find((s) => s.type === 'youtube') : undefined) ||
      collected.find((s) => s.type === 'youtube') ||
      collected[0] ||
      null;

    let notice: string | null = null;
    if (collected.length === 0) {
      notice = 'Este episodio no tiene una versión en vídeo disponible.';
    } else if (
      collected.length === 1 &&
      collected[0].type === 'rss-mov'
    ) {
      notice =
        'MOV video streams depend on browser codec support; switch to audio if playback stalls.';
    }

    const payload: PodcastVideoResolutionResponse = {
      episodeId,
      hasPlayableVideo: collected.length > 0,
      recommendedSourceId: preferred ? preferred.id : null,
      selectionRequired,
      sources: collected,
      youtubeCandidates: youtubeRes.sources,
      spotifyStatus: spotifyRes.status,
      youtubeStatus: youtubeRes.status,
      notice,
    };

    if (
      payload.hasPlayableVideo ||
      payload.youtubeStatus === 'no-match' ||
      payload.youtubeStatus === 'embed_restricted'
    ) {
      setMemCache(cacheKey, payload, 5 * 60 * 1000);
      await saveCachedPodcastVideo({
        cacheKey,
        episodeId,
        podcastId,
        podcastTitle,
        episodeTitle,
        payload,
      });
    }
    res.json(payload);
  });
}
