import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  appConfig,
  buildPgPoolConfig,
  db,
  ensureDatabaseReady,
  episodeProgress,
  followedPodcasts,
  formatSafeDbError,
  getDatabaseMode,
  getDatabaseStatusInfo,
  googlePendingAuth,
  isPostgresConfigured,
  resolvePostgresConfig,
  listeningEvents,
  localTracks,
  moodFeedback,
  moodPreferences,
  passwordResets,
  playlistUsage,
  podcastListeningEvents,
  podcastVideoCache,
  pool,
  probePostgresReadOnly,
  rankingAlbumCatalog,
  rankingPreferences,
  rankingReviews,
  roomActivity,
  roomMembers,
  roomQueue,
  rooms,
  roomVotes,
  savedEpisodes,
  spotifyConnections,
  spotifyPendingAuth,
  trackRatingHistory,
  trackRatings,
  userAvatars,
  users,
  userSessions,
  userState,
} from '../src/db/index.ts';

export {
  appConfig,
  buildPgPoolConfig,
  db,
  ensureDatabaseReady,
  episodeProgress,
  followedPodcasts,
  formatSafeDbError,
  getDatabaseMode,
  getDatabaseStatusInfo,
  googlePendingAuth,
  isPostgresConfigured,
  resolvePostgresConfig,
  listeningEvents,
  localTracks,
  moodFeedback,
  moodPreferences,
  passwordResets,
  playlistUsage,
  podcastListeningEvents,
  podcastVideoCache,
  pool,
  probePostgresReadOnly,
  rankingAlbumCatalog,
  rankingPreferences,
  rankingReviews,
  roomActivity,
  roomMembers,
  roomQueue,
  rooms,
  roomVotes,
  savedEpisodes,
  spotifyConnections,
  spotifyPendingAuth,
  trackRatingHistory,
  trackRatings,
  userAvatars,
  users,
  userSessions,
  userState,
};

export type DbUserRow = typeof users.$inferSelect;
export type DbUserAvatarRow = typeof userAvatars.$inferSelect;
export type DbSpotifyConnectionRow = typeof spotifyConnections.$inferSelect;
export type DbSpotifyPendingRow = typeof spotifyPendingAuth.$inferSelect;
export type DbGooglePendingRow = typeof googlePendingAuth.$inferSelect;
export type DbUserStateRow = typeof userState.$inferSelect;
export type DbPlaylistUsageRow = typeof playlistUsage.$inferSelect;
export type DbListeningEventRow = typeof listeningEvents.$inferSelect;
export type DbLocalTrackRow = typeof localTracks.$inferSelect;
export type DbRoomRow = typeof rooms.$inferSelect;
export type DbRoomActivityRow = typeof roomActivity.$inferSelect;
export type DbFollowedPodcastRow = typeof followedPodcasts.$inferSelect;
export type DbSavedEpisodeRow = typeof savedEpisodes.$inferSelect;
export type DbEpisodeProgressRow = typeof episodeProgress.$inferSelect;
export type DbPodcastListeningEventRow = typeof podcastListeningEvents.$inferSelect;
export type DbPodcastVideoCacheRow = typeof podcastVideoCache.$inferSelect;
export type DbTrackRatingRow = typeof trackRatings.$inferSelect;
export type DbRankingAlbumCatalogRow = typeof rankingAlbumCatalog.$inferSelect;
export type DbRankingPreferencesRow = typeof rankingPreferences.$inferSelect;
export type DbTrackRatingHistoryRow = typeof trackRatingHistory.$inferSelect;
export type DbRankingReviewRow = typeof rankingReviews.$inferSelect;

let legacyMigrationChecked = false;
let legacyMigrationPromise: Promise<void> | null = null;

/**
 * Safely imports pre-existing SQLite data into Cloud SQL PostgreSQL once
 * if VYBE_SQLITE_MIGRATE_PATH / VYBE_DB_PATH / data/vybe.db / .vybe-cache/vybe.db has rows.
 * Never drops, truncates, or overwrites existing PostgreSQL accounts.
 */
export async function ensureLegacySqliteImportedOnce(): Promise<void> {
  if (!isPostgresConfigured()) {
    legacyMigrationChecked = true;
    return;
  }
  if (legacyMigrationChecked) return;
  if (legacyMigrationPromise) {
    await legacyMigrationPromise;
    return;
  }

  legacyMigrationPromise = (async () => {
    try {
      await ensureDatabaseReady();

      const configured = (
        process.env.VYBE_SQLITE_MIGRATE_PATH ||
        process.env.VYBE_DB_PATH ||
        ''
      ).trim();
      const candidates = [
        configured
          ? path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured)
          : null,
        path.resolve(process.cwd(), 'data/vybe.db'),
        path.resolve(process.cwd(), '.vybe-cache/vybe.db'),
      ].filter((p): p is string => Boolean(p));

      const candidatePath = candidates.find((p) => fs.existsSync(p));
      if (!candidatePath) {
        legacyMigrationChecked = true;
        return;
      }

      const sqlite = new DatabaseSync(candidatePath, { readOnly: true });
      try {
        const tableRows = sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all() as Array<{ name: string }>;
        const existingTables = new Set(tableRows.map((t) => t.name));
        if (!existingTables.has('users')) {
          legacyMigrationChecked = true;
          return;
        }

        const userRows = sqlite
          .prepare('SELECT * FROM users')
          .all() as Array<{
          id: string;
          uid?: string | null;
          auth_provider?: string | null;
          email: string;
          display_name: string;
          password_hash: string;
          recovery_key_hash: string;
          avatar_color: string;
          avatar_updated_at?: number;
          created_at: number;
          updated_at: number;
        }>;
        if (!userRows || userRows.length === 0) {
          legacyMigrationChecked = true;
          return;
        }

        for (const u of userRows) {
          await db
            .insert(users)
            .values({
              id: u.id,
              uid: u.uid ?? null,
              authProvider: u.auth_provider || 'password',
              email: String(u.email).trim().toLowerCase(),
              displayName: u.display_name,
              passwordHash: u.password_hash || '',
              recoveryKeyHash: u.recovery_key_hash || '',
              avatarColor: u.avatar_color || '#4A3BD1',
              avatarUpdatedAt: Number(u.avatar_updated_at || 0),
              createdAt: Number(u.created_at || Date.now()),
              updatedAt: Number(u.updated_at || Date.now()),
            })
            .onConflictDoNothing();
        }

        if (existingTables.has('user_state')) {
          const states = sqlite
            .prepare('SELECT * FROM user_state')
            .all() as Array<Record<string, unknown>>;
          for (const s of states) {
            await db
              .insert(userState)
              .values({
                userId: String(s.user_id),
                settingsJson: (s.settings_json as string) ?? null,
                favoritesJson: (s.favorites_json as string) ?? null,
                savedAlbumsJson: (s.saved_albums_json as string) ?? null,
                playlistsJson: (s.playlists_json as string) ?? null,
                lyricsOverridesJson: (s.lyrics_overrides_json as string) ?? null,
                metadataOverridesJson:
                  (s.metadata_overrides_json as string) ?? null,
                trackCacheJson: (s.track_cache_json as string) ?? null,
                updatedAt: Number(s.updated_at || Date.now()),
              })
              .onConflictDoNothing();
          }
        }

        if (existingTables.has('listening_events')) {
          const events = sqlite
            .prepare('SELECT * FROM listening_events')
            .all() as Array<Record<string, unknown>>;
          for (const ev of events) {
            await db
              .insert(listeningEvents)
              .values({
                id: String(ev.id),
                userId: String(ev.user_id),
                spotifyUserId: String(ev.spotify_user_id || 'local'),
                trackId: String(ev.track_id),
                trackTitle: String(ev.track_title),
                artistId: String(ev.artist_id || ''),
                artistName: String(ev.artist_name),
                albumId: String(ev.album_id || ''),
                albumTitle: String(ev.album_title || ''),
                artwork: String(ev.artwork || ''),
                genresJson: String(ev.genres_json || '[]'),
                sourceType: String(ev.source_type || 'spotify'),
                listenedMs: Number(ev.listened_ms || 0),
                trackDurationMs: Number(ev.track_duration_ms || 0),
                startedAt: Number(ev.started_at || Date.now()),
                endedAt: Number(ev.ended_at || Date.now()),
                dayKey: String(ev.day_key),
                hourOfDay: Number(ev.hour_of_day || 0),
                roomId: (ev.room_id as string) ?? null,
                sessionNonce: String(ev.session_nonce),
                isNewPlay: Number(ev.is_new_play ?? 1),
              })
              .onConflictDoNothing();
          }
        }

        console.log(
          `[VYBE Migration] Checked legacy SQLite (${userRows.length} users synced).`
        );
      } finally {
        sqlite.close();
      }
      legacyMigrationChecked = true;
    } catch (err) {
      console.error(
        '[VYBE Migration] Legacy SQLite check failed:',
        formatSafeDbError(err)
      );
      legacyMigrationChecked = false;
    } finally {
      legacyMigrationPromise = null;
    }
  })();

  await legacyMigrationPromise;
}
