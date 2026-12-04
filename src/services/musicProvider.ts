import {
  MusicProviderInfo,
  SpotifyStatusInfo,
} from '../types/music';

export function getRegisteredProviders(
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
          ? `Connected${spAccountLabel}. Full Spotify catalog discovery, artwork, and Chrome Web Playback SDK active.`
          : `Connected${spAccountLabel}. Catalog discovery, artwork, and metadata active.${
              spPremium
                ? ' Web Playback SDK activates automatically in supported browsers (Google Chrome with DRM enabled).'
                : ' Full track streaming requires Spotify Premium; 30-second previews play when provided by Spotify.'
            }`
        : spConfigured
          ? 'Spotify OAuth PKCE is ready. Connect your Spotify account to explore your library, search the catalog, and play music.'
          : spotifyStatus?.missingEnvVars && spotifyStatus.missingEnvVars.length > 0
            ? `Pending server configuration. Missing: ${spotifyStatus.missingEnvVars.join(', ')}.`
            : 'Set SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI on the server to enable Spotify sign-in.',
    },
    {
      id: 'local',
      name: 'Local Media Files',
      status: 'connected',
      capabilities: ['playback', 'metadata'],
      authRequirement: 'None (Browser File API & Web Audio AnalyserNode)',
      requiresSubscription: false,
      capabilityDetails: {
        search: false,
        metadata: true,
        artwork: true,
        artistProfiles: false,
        albumDiscovery: false,
        playback: true,
      },
      description:
        'Load your own authorized audio or video files directly from disk with real-time Web Audio spectrum analysis.',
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

export function formatTotalDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 min';
  const totalMins = Math.round(seconds / 60);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) {
    return `${hours} hr ${mins} min`;
  }
  return `${totalMins} min`;
}
