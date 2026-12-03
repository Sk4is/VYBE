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
    name: 'VYBE Demo Audio Engine',
    status: 'connected',
    description:
      'Accessible synthesized demonstration audio supporting real Web Audio AnalyserNode waveform borders.',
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
    if (!track.synth) return null;
    return getOrCreateDemoAudioUrl(track.id, track.duration, track.synth);
  }
}

export const localDemoProvider = new LocalDemoProvider();

export function getRegisteredProviders(youtubeConfigured: boolean): MusicProviderInfo[] {
  return [
    {
      id: 'youtube',
      name: 'YouTube Data API v3 + IFrame Player',
      status: youtubeConfigured ? 'connected' : 'not-configured',
      description: youtubeConfigured
        ? 'Active server-side discovery and official compliant YouTube IFrame playback.'
        : 'Server YOUTUBE_API_KEY secret not detected; add it in AI Studio Secrets to enable YouTube search & playback.',
    },
    localDemoProvider.info,
    {
      id: 'spotify',
      name: 'Spotify Web Playback',
      status: 'not-configured',
      description:
        'Modular adapter slot ready for future OAuth + Web Playback SDK integration.',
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
