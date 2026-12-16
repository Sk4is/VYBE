import type { SpotifySubscriptionTier, Track } from '../types/music';
import type { QuickPreviewCapability } from './quickPreviewLogic';
import { resolveCanonicalTrackIdentity } from './rankingsLogic';

export type SecondaryProviderId =
  | 'local-audio'
  | 'spotify-preview'
  | 'spotify-premium'
  | 'spotify-free'
  | 'youtube-music'
  | 'apple-music'
  | 'amazon-music'
  | 'soundcloud'
  | 'windows-external';

export type SecondaryLimitationCode =
  | 'none'
  | 'spotify-single-session'
  | 'spotify-free-tier'
  | 'spotify-no-preview-clip'
  | 'provider-not-integrated'
  | 'unimplemented-external';

export interface SecondaryPlaybackAdapterCapabilities {
  providerId: SecondaryProviderId;
  providerLabel: string;
  supportsFullTrack: boolean;
  canCreateIndependentSession: boolean;
  supportsPauseMainWithoutReplace: boolean;
  supportsSeek: boolean;
  supportsFullSeek: boolean;
  supportsDurationAndPosition: boolean;
  supportsIndependentStop: boolean;
  requiresSubscription: boolean;
  requiresSdkOrAuth: boolean;
  requiresInstalledApp: boolean;
  platforms: ('desktop-web' | 'mobile-web')[];
  isFixedExcerpt: boolean;
  trackDurationSec: number;
  clipDurationSec: number;
  limitationCode: SecondaryLimitationCode;
  technicalSummary: string;
}

export interface SecondaryPlaybackAdapterEvents {
  onMetadata?: (info: { durationSec: number }) => void;
  onPosition?: (positionSec: number) => void;
  onStateChange?: (
    state: 'loading' | 'playing' | 'paused' | 'ended' | 'stopped'
  ) => void;
  onBufferingChange?: (buffering: boolean) => void;
  onError?: (message: string) => void;
}

export interface SecondaryPlaybackAdapter {
  readonly id: SecondaryProviderId;
  load(
    track: Track,
    resolvedUrl: string,
    events?: SecondaryPlaybackAdapterEvents
  ): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(seconds: number): Promise<number | null>;
  stop(): void;
  setVolume(gain01: number): void;
  getDuration(): number;
  getPosition(): number;
  getCapabilities(): SecondaryPlaybackAdapterCapabilities;
  dispose(): void;
}

/**
 * Authoritative capability matrix evaluated for every music source / provider
 * against VYBE's real architecture, official provider SDK policies, and
 * independent secondary playback requirements.
 */
export const SECONDARY_PROVIDER_CAPABILITY_MATRIX: Record<
  SecondaryProviderId,
  SecondaryPlaybackAdapterCapabilities
> = {
  'local-audio': {
    providerId: 'local-audio',
    providerLabel: 'Uploaded MP3 (Backblaze B2 / Local)',
    supportsFullTrack: true,
    canCreateIndependentSession: true,
    supportsPauseMainWithoutReplace: true,
    supportsSeek: true,
    supportsFullSeek: true,
    supportsDurationAndPosition: true,
    supportsIndependentStop: true,
    requiresSubscription: false,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: ['desktop-web', 'mobile-web'],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'none',
    technicalSummary:
      'Authorized HTTP byte-range stream (/api/local-tracks/:id/stream) or local object URL played in a dedicated HTML5 <audio> element completely isolated from main player state, queue, and Replay history.',
  },
  'spotify-preview': {
    providerId: 'spotify-preview',
    providerLabel: 'Spotify · Official 30s Clip',
    supportsFullTrack: false,
    canCreateIndependentSession: true,
    supportsPauseMainWithoutReplace: true,
    supportsSeek: true,
    supportsFullSeek: false,
    supportsDurationAndPosition: true,
    supportsIndependentStop: true,
    requiresSubscription: false,
    requiresSdkOrAuth: false,
    requiresInstalledApp: false,
    platforms: ['desktop-web', 'mobile-web'],
    isFixedExcerpt: true,
    trackDurationSec: 30,
    clipDurationSec: 30,
    limitationCode: 'spotify-single-session',
    technicalSummary:
      'Isolated HTML5 <audio> for official Spotify catalog preview_url MP3 (~30s excerpt only). Seeking is bounded to the ~30s clip; full-track independent playback is not authorized by Spotify.',
  },
  'spotify-premium': {
    providerId: 'spotify-premium',
    providerLabel: 'Spotify Premium (SDK / Connect)',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: true,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: ['desktop-web'],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'spotify-single-session',
    technicalSummary:
      'Spotify Web Playback SDK and Connect enforce one active user playback session/context at a time; playing Song B through Spotify SDK/Connect overwrites Song A in Spotify.',
  },
  'spotify-free': {
    providerId: 'spotify-free',
    providerLabel: 'Spotify Free',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: true,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: ['desktop-web', 'mobile-web'],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'spotify-free-tier',
    technicalSummary:
      'Spotify Free accounts cannot stream full on-demand tracks via Web Playback SDK or Connect REST endpoints (Spotify returns 403 Premium Required); only catalog 30s preview_url excerpts work when provided.',
  },
  'youtube-music': {
    providerId: 'youtube-music',
    providerLabel: 'YouTube Music',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: false,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: [],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'provider-not-integrated',
    technicalSummary:
      'YouTube Music is not an integrated playback provider in VYBE; covert YouTube embeds/scraping are disabled to respect licensing and independent audio player behavior.',
  },
  'apple-music': {
    providerId: 'apple-music',
    providerLabel: 'Apple Music',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: true,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: [],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'provider-not-integrated',
    technicalSummary:
      'Apple MusicKit JS is not integrated (requires Apple Developer MusicKit developer/user tokens, active subscription, and single MusicKit instance playback).',
  },
  'amazon-music': {
    providerId: 'amazon-music',
    providerLabel: 'Amazon Music',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: true,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: [],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'provider-not-integrated',
    technicalSummary:
      'Amazon Music does not provide an open third-party browser streaming SDK for independent full-track playback in web apps.',
  },
  soundcloud: {
    providerId: 'soundcloud',
    providerLabel: 'SoundCloud',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: false,
    requiresSdkOrAuth: true,
    requiresInstalledApp: false,
    platforms: [],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'provider-not-integrated',
    technicalSummary:
      'SoundCloud API/OAuth streaming is not integrated in VYBE (track availability and full-stream access depend on SoundCloud OAuth client approval and rights-holder streamable flags).',
  },
  'windows-external': {
    providerId: 'windows-external',
    providerLabel: 'Windows External Player',
    supportsFullTrack: false,
    canCreateIndependentSession: false,
    supportsPauseMainWithoutReplace: false,
    supportsSeek: false,
    supportsFullSeek: false,
    supportsDurationAndPosition: false,
    supportsIndependentStop: false,
    requiresSubscription: false,
    requiresSdkOrAuth: false,
    requiresInstalledApp: true,
    platforms: [],
    isFixedExcerpt: false,
    trackDurationSec: 0,
    clipDurationSec: 0,
    limitationCode: 'unimplemented-external',
    technicalSummary:
      'Future external Windows desktop companion playback integration is not implemented in this browser runtime.',
  },
};

export function toLegacyQuickPreviewCapability(
  caps: SecondaryPlaybackAdapterCapabilities
): QuickPreviewCapability {
  return {
    sourceKind:
      caps.providerId === 'local-audio'
        ? 'local-audio'
        : caps.providerId === 'spotify-preview'
          ? 'spotify-preview'
          : 'none',
    supportsFullSeek: caps.supportsFullSeek,
    supportsSeekInClip: caps.supportsSeek,
    isIsolated: caps.canCreateIndependentSession,
    isFixedExcerpt: caps.isFixedExcerpt,
    trackDurationSec: caps.trackDurationSec,
    clipDurationSec: caps.clipDurationSec,
  };
}

export function classifySpotifyLimitation(
  tier: SpotifySubscriptionTier | undefined
): SecondaryLimitationCode {
  if (tier === 'free') return 'spotify-free-tier';
  return 'spotify-single-session';
}

function normalizeTextToken(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|with)\b.*$/i, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Searches the authenticated user's uploaded Backblaze B2 / local audio library
 * for an authorized full-track MP3 matching a catalog track. Never triggers a
 * silent switch: callers surface this candidate explicitly for user consent.
 */
export function findOwnedLocalTrackCandidate(
  targetTrack: Track,
  localTracks: Track[]
): Track | null {
  if (!Array.isArray(localTracks) || localTracks.length === 0) return null;

  const playableLocals = localTracks.filter(
    (t) =>
      t &&
      t.sourceType === 'local' &&
      Boolean(t.audioUrl) &&
      t.mediaAvailable !== false
  );
  if (playableLocals.length === 0) return null;

  if (targetTrack.sourceType === 'local' && targetTrack.audioUrl) {
    return (
      playableLocals.find((t) => t.id === targetTrack.id) ?? targetTrack
    );
  }

  const targetIsrc = targetTrack.isrc?.trim().toUpperCase();
  if (targetIsrc) {
    const byIsrc = playableLocals.find(
      (t) => t.isrc?.trim().toUpperCase() === targetIsrc
    );
    if (byIsrc) return byIsrc;
  }

  const targetIdentity = resolveCanonicalTrackIdentity({
    id: targetTrack.id,
    sourceType: targetTrack.sourceType,
    spotifyId: targetTrack.spotifyId ?? null,
    isrc: targetTrack.isrc ?? null,
    title: targetTrack.title,
    artistName: targetTrack.artistName,
    albumId: targetTrack.albumId,
    albumTitle: targetTrack.albumTitle,
    duration: targetTrack.duration,
  });

  const targetTitleNorm = normalizeTextToken(targetTrack.title);
  const targetArtistNorm = normalizeTextToken(targetTrack.artistName);

  for (const local of playableLocals) {
    const localIdentity = resolveCanonicalTrackIdentity({
      id: local.id,
      sourceType: local.sourceType,
      localTrackId: local.id,
      localSha256: local.sha256 ?? null,
      isrc: local.isrc ?? null,
      title: local.title,
      artistName: local.artistName,
      albumId: local.albumId,
      albumTitle: local.albumTitle,
      duration: local.duration,
    });
    if (
      localIdentity.canonicalTrackKey === targetIdentity.canonicalTrackKey
    ) {
      return local;
    }
    if (targetTitleNorm && targetArtistNorm) {
      const localTitle = normalizeTextToken(local.title);
      const localArtist = normalizeTextToken(local.artistName);
      if (
        localTitle === targetTitleNorm &&
        (localArtist === targetArtistNorm ||
          localArtist.includes(targetArtistNorm) ||
          targetArtistNorm.includes(localArtist))
      ) {
        return local;
      }
    }
  }

  return null;
}

class HtmlAudioSecondaryAdapter implements SecondaryPlaybackAdapter {
  readonly id: 'local-audio' | 'spotify-preview';
  private audio: HTMLAudioElement | null = null;
  private events: SecondaryPlaybackAdapterEvents = {};
  private caps: SecondaryPlaybackAdapterCapabilities;
  private volumeGain = 1;
  private disposed = false;
  private cleanupListeners: (() => void) | null = null;

  constructor(providerId: 'local-audio' | 'spotify-preview') {
    this.id = providerId;
    this.caps = { ...SECONDARY_PROVIDER_CAPABILITY_MATRIX[providerId] };
  }

  private ensureElement(): HTMLAudioElement {
    if (this.audio) return this.audio;
    if (typeof Audio === 'undefined') {
      throw new Error('HTML5 Audio is unavailable in this environment');
    }
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.volume = Math.max(0, Math.min(1, this.volumeGain));
    el.muted = this.volumeGain <= 0;

    const onLoadedMetadata = () => {
      if (this.disposed) return;
      const realDur =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      if (realDur > 0) {
        if (this.id === 'local-audio') {
          this.caps = {
            ...this.caps,
            trackDurationSec: realDur,
            clipDurationSec: realDur,
          };
        } else {
          this.caps = {
            ...this.caps,
            clipDurationSec: realDur,
          };
        }
        this.events.onMetadata?.({ durationSec: realDur });
      }
    };

    const onWaiting = () => {
      if (!this.disposed) this.events.onBufferingChange?.(true);
    };
    const onPlaying = () => {
      if (this.disposed) return;
      this.events.onBufferingChange?.(false);
      this.events.onStateChange?.('playing');
    };
    const onPause = () => {
      if (this.disposed) return;
      if (!el.ended) {
        this.events.onStateChange?.('paused');
      }
    };
    const onTimeUpdate = () => {
      if (!this.disposed) {
        this.events.onPosition?.(Number.isFinite(el.currentTime) ? el.currentTime : 0);
      }
    };
    const onEnded = () => {
      if (!this.disposed) {
        this.events.onBufferingChange?.(false);
        this.events.onStateChange?.('ended');
      }
    };
    const onError = () => {
      if (this.disposed) return;
      // Ignore synthetic error fired after clear/unload (src removed)
      if (!el.getAttribute('src')) return;
      this.events.onBufferingChange?.(false);
      this.events.onError?.(
        this.id === 'local-audio'
          ? 'Unable to load authorized audio stream.'
          : 'Unable to load Spotify preview clip.'
      );
    };

    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('pause', onPause);
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);

    this.cleanupListeners = () => {
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
    };

    this.audio = el;
    return el;
  }

  async load(
    track: Track,
    resolvedUrl: string,
    events: SecondaryPlaybackAdapterEvents = {}
  ): Promise<void> {
    if (this.disposed) {
      throw new Error('Cannot load on disposed secondary playback adapter');
    }
    this.events = events;
    const baseCaps = SECONDARY_PROVIDER_CAPABILITY_MATRIX[this.id];
    const knownDur =
      typeof track.duration === 'number' &&
      Number.isFinite(track.duration) &&
      track.duration > 0
        ? track.duration
        : 0;

    this.caps = {
      ...baseCaps,
      trackDurationSec:
        this.id === 'local-audio' ? knownDur : knownDur || 30,
      clipDurationSec: this.id === 'local-audio' ? knownDur : 30,
    };

    const el = this.ensureElement();
    this.events.onStateChange?.('loading');
    this.events.onBufferingChange?.(true);
    el.pause();
    el.src = resolvedUrl;
    el.load();
  }

  async play(): Promise<void> {
    if (this.disposed || !this.audio) return;
    await this.audio.play();
  }

  async pause(): Promise<void> {
    if (this.disposed || !this.audio) return;
    this.audio.pause();
  }

  async seek(seconds: number): Promise<number | null> {
    if (this.disposed || !this.audio || !Number.isFinite(seconds)) {
      return null;
    }
    const maxDur = this.getDuration();
    const upper = maxDur > 0 ? Math.max(0, maxDur - 0.25) : Math.max(0, seconds);
    const clamped = Math.max(0, Math.min(upper, seconds));
    try {
      this.audio.currentTime = clamped;
      this.events.onPosition?.(clamped);
      return clamped;
    } catch {
      return null;
    }
  }

  stop(): void {
    if (!this.audio) return;
    try {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    } catch {
      // Ignore stop cleanup error
    }
    this.events.onBufferingChange?.(false);
    this.events.onStateChange?.('stopped');
  }

  setVolume(gain01: number): void {
    const safe = Number.isFinite(gain01)
      ? Math.max(0, Math.min(1, gain01))
      : 1;
    this.volumeGain = safe;
    if (this.audio) {
      this.audio.volume = safe;
      this.audio.muted = safe <= 0;
    }
  }

  getDuration(): number {
    if (
      this.audio &&
      Number.isFinite(this.audio.duration) &&
      this.audio.duration > 0
    ) {
      return this.audio.duration;
    }
    return this.caps.supportsFullSeek
      ? this.caps.trackDurationSec
      : this.caps.clipDurationSec;
  }

  getPosition(): number {
    if (this.audio && Number.isFinite(this.audio.currentTime)) {
      return Math.max(0, this.audio.currentTime);
    }
    return 0;
  }

  getCapabilities(): SecondaryPlaybackAdapterCapabilities {
    return { ...this.caps };
  }

  dispose(): void {
    this.stop();
    this.cleanupListeners?.();
    this.cleanupListeners = null;
    this.audio = null;
    this.events = {};
    this.disposed = true;
  }
}

export function createSecondaryPlaybackAdapter(
  providerId: 'local-audio' | 'spotify-preview'
): SecondaryPlaybackAdapter {
  return new HtmlAudioSecondaryAdapter(providerId);
}
