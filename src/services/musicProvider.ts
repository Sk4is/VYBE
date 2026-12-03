import { DEMO_ALBUMS, DEMO_ARTISTS, DEMO_TRACKS } from '../data/catalog';
import { getOrCreateDemoAudioUrl } from './demoAudioGenerator';
import {
  Album,
  Artist,
  MusicProviderInfo,
  ProviderId,
  SpotifyStatusInfo,
  Track,
} from '../types/music';

export interface MusicProviderAdapter {
  readonly id: ProviderId;
  readonly info: MusicProviderInfo;
  getTracks(): Track[];
  getAlbums(): Album[];
  getArtists(): Artist[];
  resolveAudioUrl(track: Track): string | null;
}

class LocalDemoProvider implements MusicProviderAdapter {
  readonly id: ProviderId = 'local-demo';
  readonly info: MusicProviderInfo = {
    id: 'local-demo',
    name: 'Local & Demo Audio',
    status: 'connected',
    capabilities: ['playback', 'metadata'],
    authRequirement: 'None (Browser Web Audio & File API)',
    requiresSubscription: false,
    capabilityDetails: {
      search: false,
      metadata: true,
      artwork: true,
      artistProfiles: true,
      albumDiscovery: true,
      playback: true,
    },
    description:
      'Authorized local audio/video files & synthesized demo tracks with live Web Audio AnalyserNode spectrum.',
  };

  getTracks(): Track[] {
    return DEMO_TRACKS;
  }

  getAlbums(): Album[] {
    return DEMO_ALBUMS;
  }

  getArtists(): Artist[] {
    return DEMO_ARTISTS;
  }

  resolveAudioUrl(track: Track): string | null {
    if (track.audioUrl) return track.audioUrl;
    if (!track.synth) return null;
    return getOrCreateDemoAudioUrl(track.id, track.duration, track.synth);
  }
}

export const localDemoProvider = new LocalDemoProvider();

export function getRegisteredProviders(
  youtubeConfigured: boolean,
  spotifyStatus?: SpotifyStatusInfo | null
): MusicProviderInfo[] {
  const spConfigured = Boolean(spotifyStatus?.configured);
  const spAuthed = Boolean(spotifyStatus?.authenticated);
  const spStatus: MusicProviderInfo['status'] = spAuthed
    ? 'connected'
    : spConfigured
      ? 'not-configured'
      : 'pending-configuration';

  return [
    {
      id: 'youtube',
      name: 'YouTube Music & Video',
      status: youtubeConfigured ? 'connected' : 'not-configured',
      capabilities: ['search', 'playback', 'metadata'],
      authRequirement: 'Server YOUTUBE_API_KEY + Official YouTube IFrame Player',
      requiresSubscription: false,
      capabilityDetails: {
        search: youtubeConfigured,
        metadata: true,
        artwork: true,
        artistProfiles: true,
        albumDiscovery: true,
        playback: true,
      },
      description: youtubeConfigured
        ? 'Connected server-side YouTube Data API search with MusicBrainz/Cover Art Archive metadata & official compliant IFrame Player playback.'
        : 'Server YOUTUBE_API_KEY secret not detected; add it in Secrets to enable YouTube search & playback.',
    },
    localDemoProvider.info,
    {
      id: 'spotify',
      name: 'Spotify',
      status: spStatus,
      capabilities: ['search', 'metadata', 'playback'],
      authRequirement: 'Spotify OAuth 2.0 PKCE + Web Playback SDK (Premium)',
      requiresSubscription: true,
      configReason: spotifyStatus?.reason ?? null,
      capabilityDetails: {
        search: spAuthed,
        metadata: spAuthed,
        artwork: spAuthed,
        artistProfiles: spAuthed,
        albumDiscovery: spAuthed,
        playback: false, // Never claim verified active playback before user Web Playback SDK test
      },
      description: spAuthed
        ? `Spotify OAuth connected${spotifyStatus?.displayName ? ` as ${spotifyStatus.displayName}` : ''}. Catalog search & metadata adapter active; Web Playback SDK requires a permanent public HTTPS redirect URI and live Premium verification.`
        : spConfigured
          ? 'Spotify OAuth PKCE credentials configured on server. Sign in from Music Sources to connect your account.'
          : 'Prepared (OAuth 2.0 PKCE). Awaiting permanent deployment URL + SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI before enabling authentication.',
    },
    {
      id: 'soundcloud',
      name: 'SoundCloud',
      status: 'not-configured',
      capabilities: ['search', 'metadata', 'playback'],
      authRequirement: 'SoundCloud OAuth 2.1 Client Credentials / PKCE',
      requiresSubscription: false,
      capabilityDetails: {
        search: false,
        metadata: false,
        artwork: false,
        artistProfiles: false,
        albumDiscovery: false,
        playback: false,
      },
      description:
        'Not configured. Adapter slot reserved for SoundCloud track discovery, artist profiles, and authorized stream playback.',
    },
    {
      id: 'apple-music',
      name: 'Apple Music',
      status: 'not-configured',
      capabilities: ['search', 'metadata', 'playback'],
      authRequirement: 'Apple MusicKit JS Developer Token + Subscriber Auth',
      requiresSubscription: true,
      capabilityDetails: {
        search: false,
        metadata: false,
        artwork: false,
        artistProfiles: false,
        albumDiscovery: false,
        playback: false,
      },
      description:
        'Not configured. Adapter slot reserved for MusicKit JS catalog discovery, artwork/metadata enrichment, and Apple Music playback.',
    },
  ];
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
