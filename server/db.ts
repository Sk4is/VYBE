import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const ROOT_DIR = process.cwd();
const DEFAULT_CACHE_DIR = path.resolve(ROOT_DIR, '.vybe-cache');

function resolveDbPath(): string {
  const configured = (process.env.VYBE_DB_PATH || '').trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(ROOT_DIR, configured);
  }
  return path.resolve(DEFAULT_CACHE_DIR, 'vybe.db');
}

export const VYBE_DB_PATH = resolveDbPath();

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(path.dirname(VYBE_DB_PATH), { recursive: true });
  const db = new DatabaseSync(VYBE_DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      recovery_key_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      avatar_updated_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_avatars (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      image_data BLOB NOT NULL,
      byte_size INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_user_id ON password_resets(user_id);

    CREATE TABLE IF NOT EXISTS user_state (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      settings_json TEXT,
      favorites_json TEXT,
      saved_albums_json TEXT,
      playlists_json TEXT,
      lyrics_overrides_json TEXT,
      metadata_overrides_json TEXT,
      track_cache_json TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spotify_connections (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      access_token TEXT NOT NULL,
      refresh_token TEXT,
      expires_at INTEGER NOT NULL,
      scope TEXT NOT NULL DEFAULT '',
      spotify_user_id TEXT,
      display_name TEXT,
      product TEXT,
      country TEXT,
      avatar_url TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spotify_pending_auth (
      state TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_verifier TEXT NOT NULL,
      redirect_uri TEXT NOT NULL,
      opener_origin TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_spotify_pending_created ON spotify_pending_auth(created_at);

    CREATE TABLE IF NOT EXISTS playlist_usage (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      playlist_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      play_count INTEGER NOT NULL DEFAULT 1,
      last_played_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, playlist_id)
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_usage_user_last ON playlist_usage(user_id, last_played_at DESC);

    CREATE TABLE IF NOT EXISTS listening_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      spotify_user_id TEXT NOT NULL DEFAULT 'local',
      track_id TEXT NOT NULL,
      track_title TEXT NOT NULL,
      artist_id TEXT NOT NULL DEFAULT '',
      artist_name TEXT NOT NULL,
      album_id TEXT NOT NULL DEFAULT '',
      album_title TEXT NOT NULL DEFAULT '',
      artwork TEXT NOT NULL DEFAULT '',
      genres_json TEXT NOT NULL DEFAULT '[]',
      source_type TEXT NOT NULL DEFAULT 'spotify',
      listened_ms INTEGER NOT NULL,
      track_duration_ms INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      ended_at INTEGER NOT NULL,
      day_key TEXT NOT NULL,
      hour_of_day INTEGER NOT NULL,
      room_id TEXT,
      session_nonce TEXT NOT NULL,
      is_new_play INTEGER NOT NULL DEFAULT 1
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_listening_events_nonce
      ON listening_events(user_id, session_nonce);
    CREATE INDEX IF NOT EXISTS idx_listening_events_user_ended
      ON listening_events(user_id, ended_at DESC);
    CREATE INDEX IF NOT EXISTS idx_listening_events_user_spotify_ended
      ON listening_events(user_id, spotify_user_id, ended_at DESC);

    CREATE TABLE IF NOT EXISTS mood_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      favorite_moods_json TEXT NOT NULL DEFAULT '[]',
      recent_moods_json TEXT NOT NULL DEFAULT '[]',
      selected_mood TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mood_feedback (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL,
      mood_id TEXT NOT NULL,
      vote INTEGER NOT NULL DEFAULT 0,
      tag_explicit INTEGER NOT NULL DEFAULT 0,
      track_json TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, track_id, mood_id)
    );
    CREATE INDEX IF NOT EXISTS idx_mood_feedback_user_mood
      ON mood_feedback(user_id, mood_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      invite_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      host_controls_playback INTEGER NOT NULL DEFAULT 1,
      allow_everyone_suggest INTEGER NOT NULL DEFAULT 1,
      allow_everyone_reorder INTEGER NOT NULL DEFAULT 0,
      voting_enabled INTEGER NOT NULL DEFAULT 1,
      current_track_json TEXT,
      playback_position_ms INTEGER NOT NULL DEFAULT 0,
      is_playing INTEGER NOT NULL DEFAULT 0,
      playback_updated_at INTEGER NOT NULL DEFAULT 0,
      playback_seq INTEGER NOT NULL DEFAULT 0,
      ended_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rooms_host_created ON rooms(host_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_rooms_invite_code ON rooms(invite_code);

    CREATE TABLE IF NOT EXISTS room_members (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      PRIMARY KEY (room_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_room_members_user ON room_members(user_id, last_seen_at DESC);

    CREATE TABLE IF NOT EXISTS room_queue (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL,
      track_json TEXT NOT NULL,
      added_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_by_name TEXT NOT NULL,
      mood_id TEXT,
      position INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_room_queue_room_status_pos
      ON room_queue(room_id, status, position ASC, created_at ASC);

    CREATE TABLE IF NOT EXISTS room_votes (
      queue_item_id TEXT NOT NULL REFERENCES room_queue(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (queue_item_id, user_id)
    );
  `);

  // Safe forward-compatible column migrations for pre-existing databases
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{
    name?: string;
  }>;
  if (!userCols.some((c) => c.name === 'avatar_updated_at')) {
    db.exec(
      'ALTER TABLE users ADD COLUMN avatar_updated_at INTEGER NOT NULL DEFAULT 0;'
    );
  }

  const spCols = db
    .prepare('PRAGMA table_info(spotify_connections)')
    .all() as Array<{ name?: string }>;
  if (!spCols.some((c) => c.name === 'avatar_url')) {
    db.exec('ALTER TABLE spotify_connections ADD COLUMN avatar_url TEXT;');
  }

  dbInstance = db;
  const isCustomPath = Boolean((process.env.VYBE_DB_PATH || '').trim());
  console.log(
    `[VYBE DB] SQLite ready at ${VYBE_DB_PATH} (${isCustomPath ? 'persistent VYBE_DB_PATH' : 'default .vybe-cache; set VYBE_DB_PATH for persistent volume across redeployments'})`
  );
  return db;
}

export interface DbUserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  recovery_key_hash: string;
  avatar_color: string;
  avatar_updated_at: number;
  created_at: number;
  updated_at: number;
}

export interface DbUserAvatarRow {
  user_id: string;
  mime_type: string;
  image_data: Uint8Array;
  byte_size: number;
  updated_at: number;
}

export interface DbSpotifyConnectionRow {
  user_id: string;
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  scope: string;
  spotify_user_id: string | null;
  display_name: string | null;
  product: string | null;
  country: string | null;
  avatar_url: string | null;
  updated_at: number;
}

export interface DbSpotifyPendingRow {
  state: string;
  user_id: string;
  code_verifier: string;
  redirect_uri: string;
  opener_origin: string;
  created_at: number;
}

export interface DbUserStateRow {
  user_id: string;
  settings_json: string | null;
  favorites_json: string | null;
  saved_albums_json: string | null;
  playlists_json: string | null;
  lyrics_overrides_json: string | null;
  metadata_overrides_json: string | null;
  track_cache_json: string | null;
  updated_at: number;
}

export interface DbPlaylistUsageRow {
  user_id: string;
  playlist_id: string;
  kind: string;
  play_count: number;
  last_played_at: number;
}

export interface DbListeningEventRow {
  id: string;
  user_id: string;
  spotify_user_id: string;
  track_id: string;
  track_title: string;
  artist_id: string;
  artist_name: string;
  album_id: string;
  album_title: string;
  artwork: string;
  genres_json: string;
  source_type: string;
  listened_ms: number;
  track_duration_ms: number;
  started_at: number;
  ended_at: number;
  day_key: string;
  hour_of_day: number;
  room_id: string | null;
  session_nonce: string;
  is_new_play: number;
}

export interface DbRoomRow {
  id: string;
  invite_code: string;
  title: string;
  host_user_id: string;
  host_controls_playback: number;
  allow_everyone_suggest: number;
  allow_everyone_reorder: number;
  voting_enabled: number;
  current_track_json: string | null;
  playback_position_ms: number;
  is_playing: number;
  playback_updated_at: number;
  playback_seq: number;
  ended_at: number | null;
  created_at: number;
}
