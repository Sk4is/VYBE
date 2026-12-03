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
  spotifyStatus?: SpotifyStatusInfo | null,
  spotifySdkReady = false
): MusicProviderInfo[] {
  const spConfigured = Boolean(spotifyStatus?.configured);
  const spAuthed = Boolean(spotifyStatus?.authenticated);
  const spPremium = spotifyStatus?.product === 'premium';
  const spPlaybackReady = Boolean(spAuthed && spPremium && spotifySdkReady);
  const spStatus: MusicProviderInfo['status'] = spAuthed
    ? 'connected'
    : spConfigured
      ? 'not-configured'
      : 'pending-configuration';

  const spAccountLabel = spotifyStatus?.displayName
    ? ` as ${spotifyStatus.displayName}${spotifyStatus.product ? ` (${spotifyStatus.product})` : ''}`
    : '';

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
        playback: spPlaybackReady,
      },
      description: spAuthed
        ? spPlaybackReady
          ? `Connected${spAccountLabel}. Spotify catalog search, artwork/metadata & Web Playback SDK active.`
          : `Connected${spAccountLabel}. Catalog search, artwork & metadata active.${
              spPremium
                ? ' Web Playback SDK initializes on track playback (requires browser DRM); YouTube matching acts as fallback when available.'
                : ' Direct Web Playback requires Spotify Premium; catalog items resolve via preview or YouTube when available.'
            }`
        : spConfigured
          ? 'Spotify OAuth PKCE configured on server. Connect your Spotify account to enable catalog search & metadata.'
          : spotifyStatus?.missingEnvVars && spotifyStatus.missingEnvVars.length > 0
            ? `Pending server configuration. Missing: ${spotifyStatus.missingEnvVars.join(', ')}.`
            : 'Prepared (OAuth 2.0 PKCE). Set SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI on the server to enable sign-in.',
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
