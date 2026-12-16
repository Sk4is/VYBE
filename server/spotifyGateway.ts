import type { Request } from 'express';
import type {
  SpotifyAlbumSummary,
  SpotifyArtistSummary,
  SpotifyPlaylistSummary,
  Track,
} from '../src/types/music.ts';

export interface SpotifyServerPlaylistDetail {
  id: string;
  spotifyId: string;
  title: string;
  ownerName: string;
  ownerId?: string;
  canEdit: boolean;
  snapshotId?: string;
  artwork: string;
  totalTracks: number;
  tracks: Track[];
}

export interface SpotifyUserLibrarySnapshot {
  savedTracks: Track[];
  topTracks: Track[];
  topArtists: SpotifyArtistSummary[];
  recentlyPlayed: Track[];
  playlists: SpotifyPlaylistSummary[];
}

export interface SpotifyServerGateway {
  isConnected(req: Request): Promise<boolean>;
  searchTracks(
    req: Request,
    opts: { query: string; limit?: number; offset?: number }
  ): Promise<Track[]>;
  searchArtists(
    req: Request,
    query: string,
    limit?: number
  ): Promise<SpotifyArtistSummary[]>;
  searchAlbums(
    req: Request,
    query: string,
    limit?: number
  ): Promise<SpotifyAlbumSummary[]>;
  getArtistCatalogTracks(
    req: Request,
    artistId: string,
    opts?: { query?: string; limit?: number }
  ): Promise<{
    artist: SpotifyArtistSummary | null;
    tracks: Track[];
    albums: SpotifyAlbumSummary[];
  }>;
  getAlbumTracks(
    req: Request,
    albumId: string
  ): Promise<{
    album: SpotifyAlbumSummary | null;
    tracks: Track[];
  }>;
  getUserLibrary(req: Request): Promise<SpotifyUserLibrarySnapshot>;
  getPlaylist(
    req: Request,
    playlistId: string
  ): Promise<SpotifyServerPlaylistDetail | null>;
  createPlaylist(
    req: Request,
    name: string,
    description?: string,
    isPublic?: boolean
  ): Promise<SpotifyPlaylistSummary>;
  addTracksToPlaylist(
    req: Request,
    playlistId: string,
    uris: string[]
  ): Promise<{ snapshotId?: string | null }>;
  removeTracksFromPlaylist(
    req: Request,
    playlistId: string,
    uris: string[]
  ): Promise<{ snapshotId?: string | null }>;
  updatePlaylistDetails(
    req: Request,
    playlistId: string,
    patch: { name?: string; description?: string }
  ): Promise<void>;
}
