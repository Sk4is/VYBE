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
      'Local synthesized demonstration audio with real playback, seeking, and synchronized lyric timing.',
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
    return getOrCreateDemoAudioUrl(track.id, track.duration, track.synth);
  }
}

class UnconfiguredExternalProvider implements MusicProviderAdapter {
  readonly id: ProviderId;
  readonly info: MusicProviderInfo;

  constructor(id: ProviderId, name: string, description: string) {
    this.id = id;
    this.info = {
      id,
      name,
      status: 'not-configured',
      description,
    };
  }

  getTracks(): Track[] {
    return [];
  }

  getAlbums(): Album[] {
    return [];
  }

  getArtists(): Artist[] {
    return [];
  }

  resolveAudioUrl(): string | null {
    return null;
  }
}

export const localDemoProvider = new LocalDemoProvider();

export const REGISTERED_PROVIDERS: MusicProviderInfo[] = [
  localDemoProvider.info,
  new UnconfiguredExternalProvider(
    'spotify',
    'Spotify Web Playback',
    'Modular adapter slot ready for future OAuth + Web Playback SDK integration.'
  ).info,
  new UnconfiguredExternalProvider(
    'youtube',
    'YouTube Music Audio',
    'Modular adapter slot ready for future media API integration.'
  ).info,
];

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
