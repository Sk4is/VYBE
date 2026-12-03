import { DEMO_ALBUMS, DEMO_ARTISTS, DEMO_TRACKS } from '../data/catalog';
import { getOrCreateDemoAudioUrl } from './demoAudioGenerator';
import { Album, Artist, MusicProviderInfo, ProviderId, Track } from '../types/music';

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
    description:
      'Authorized local audio files & synthesized demo tracks with live Web Audio AnalyserNode spectrum.',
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

export function getRegisteredProviders(youtubeConfigured: boolean): MusicProviderInfo[] {
  return [
    {
      id: 'youtube',
      name: 'YouTube Music & Video',
      status: youtubeConfigured ? 'connected' : 'not-configured',
      capabilities: ['search', 'playback'],
      description: youtubeConfigured
        ? 'Connected server-side music search and official compliant YouTube IFrame Player API playback.'
        : 'Server YOUTUBE_API_KEY secret not detected; add it in Secrets to enable YouTube search & playback.',
    },
    localDemoProvider.info,
    {
      id: 'spotify',
      name: 'Spotify',
      status: 'not-configured',
      capabilities: ['search', 'metadata'],
      description:
        'Not connected. Extensible adapter slot ready for Spotify OAuth + Web Playback SDK (requires Premium playback rights).',
    },
    {
      id: 'apple-music',
      name: 'Apple Music',
      status: 'not-configured',
      capabilities: ['search', 'metadata'],
      description:
        'Not connected. Adapter slot reserved for MusicKit JS developer token & subscriber authentication.',
    },
    {
      id: 'soundcloud',
      name: 'SoundCloud',
      status: 'not-configured',
      capabilities: ['search', 'playback'],
      description:
        'Not connected. Adapter slot reserved for SoundCloud OAuth client integration.',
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
