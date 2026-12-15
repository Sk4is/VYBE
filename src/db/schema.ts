import { relations } from 'drizzle-orm';
import {
  bigint,
  customType,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    uid: text('uid').unique(),
    authProvider: text('auth_provider').notNull().default('password'),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull().default(''),
    recoveryKeyHash: text('recovery_key_hash').notNull().default(''),
    avatarColor: text('avatar_color').notNull(),
    avatarUpdatedAt: bigint('avatar_updated_at', { mode: 'number' })
      .notNull()
      .default(0),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_users_uid').on(table.uid),
    index('idx_users_email').on(table.email),
  ]
);

export const userAvatars = pgTable('user_avatars', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  mimeType: text('mime_type').notNull(),
  imageData: bytea('image_data').notNull(),
  byteSize: integer('byte_size').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const userSessions = pgTable(
  'user_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    lastSeenAt: bigint('last_seen_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_user_sessions_user_id').on(table.userId),
    index('idx_user_sessions_expires').on(table.expiresAt),
  ]
);

export const passwordResets = pgTable(
  'password_resets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    usedAt: bigint('used_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_password_resets_user_id').on(table.userId)]
);

export const userState = pgTable('user_state', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  settingsJson: text('settings_json'),
  favoritesJson: text('favorites_json'),
  savedAlbumsJson: text('saved_albums_json'),
  playlistsJson: text('playlists_json'),
  lyricsOverridesJson: text('lyrics_overrides_json'),
  metadataOverridesJson: text('metadata_overrides_json'),
  trackCacheJson: text('track_cache_json'),
  playbackQueueJson: text('playback_queue_json'),
  playlistSortPrefsJson: text('playlist_sort_prefs_json'),
  stateVersion: bigint('state_version', { mode: 'number' }).notNull().default(0),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const spotifyConnections = pgTable('spotify_connections', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token'),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  scope: text('scope').notNull().default(''),
  spotifyUserId: text('spotify_user_id'),
  displayName: text('display_name'),
  product: text('product'),
  country: text('country'),
  avatarUrl: text('avatar_url'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const spotifyPendingAuth = pgTable(
  'spotify_pending_auth',
  {
    state: text('state').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeVerifier: text('code_verifier').notNull(),
    redirectUri: text('redirect_uri').notNull(),
    openerOrigin: text('opener_origin').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [index('idx_spotify_pending_created').on(table.createdAt)]
);

export const googlePendingAuth = pgTable(
  'google_pending_auth',
  {
    state: text('state').primaryKey(),
    codeVerifier: text('code_verifier').notNull(),
    nonce: text('nonce').notNull(),
    pollSecretHash: text('poll_secret_hash').notNull(),
    redirectUri: text('redirect_uri').notNull(),
    openerOrigin: text('opener_origin').notNull(),
    status: text('status').notNull().default('pending'),
    claimCodeHash: text('claim_code_hash'),
    userId: text('user_id'),
    googleSub: text('google_sub'),
    googleEmail: text('google_email'),
    googleName: text('google_name'),
    errorMessage: text('error_message'),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_google_pending_expires').on(table.expiresAt),
    index('idx_google_pending_claim').on(table.claimCodeHash),
  ]
);

export const playlistUsage = pgTable(
  'playlist_usage',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    playlistId: text('playlist_id').notNull(),
    kind: text('kind').notNull(),
    playCount: integer('play_count').notNull().default(1),
    lastPlayedAt: bigint('last_played_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.playlistId] }),
    index('idx_playlist_usage_user_last').on(table.userId, table.lastPlayedAt),
  ]
);

export const listeningEvents = pgTable(
  'listening_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    spotifyUserId: text('spotify_user_id').notNull().default('local'),
    trackId: text('track_id').notNull(),
    trackTitle: text('track_title').notNull(),
    artistId: text('artist_id').notNull().default(''),
    artistName: text('artist_name').notNull(),
    albumId: text('album_id').notNull().default(''),
    albumTitle: text('album_title').notNull().default(''),
    artwork: text('artwork').notNull().default(''),
    genresJson: text('genres_json').notNull().default('[]'),
    sourceType: text('source_type').notNull().default('spotify'),
    listenedMs: integer('listened_ms').notNull(),
    trackDurationMs: integer('track_duration_ms').notNull().default(0),
    startedAt: bigint('started_at', { mode: 'number' }).notNull(),
    endedAt: bigint('ended_at', { mode: 'number' }).notNull(),
    dayKey: text('day_key').notNull(),
    hourOfDay: integer('hour_of_day').notNull(),
    roomId: text('room_id'),
    sessionNonce: text('session_nonce').notNull(),
    isNewPlay: integer('is_new_play').notNull().default(1),
  },
  (table) => [
    uniqueIndex('idx_listening_events_nonce').on(table.userId, table.sessionNonce),
    index('idx_listening_events_user_ended').on(table.userId, table.endedAt),
    index('idx_listening_events_user_spotify_ended').on(
      table.userId,
      table.spotifyUserId,
      table.endedAt
    ),
  ]
);

export const moodPreferences = pgTable('mood_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  favoriteMoodsJson: text('favorite_moods_json').notNull().default('[]'),
  recentMoodsJson: text('recent_moods_json').notNull().default('[]'),
  selectedMood: text('selected_mood'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const moodFeedback = pgTable(
  'mood_feedback',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackId: text('track_id').notNull(),
    moodId: text('mood_id').notNull(),
    vote: integer('vote').notNull().default(0),
    tagExplicit: integer('tag_explicit').notNull().default(0),
    trackJson: text('track_json').notNull().default('{}'),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.trackId, table.moodId] }),
    index('idx_mood_feedback_user_mood').on(
      table.userId,
      table.moodId,
      table.updatedAt
    ),
  ]
);

export const rooms = pgTable(
  'rooms',
  {
    id: text('id').primaryKey(),
    inviteCode: text('invite_code').notNull().unique(),
    title: text('title').notNull(),
    hostUserId: text('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hostControlsPlayback: integer('host_controls_playback')
      .notNull()
      .default(1),
    allowEveryoneSuggest: integer('allow_everyone_suggest')
      .notNull()
      .default(1),
    allowEveryoneReorder: integer('allow_everyone_reorder')
      .notNull()
      .default(0),
    votingEnabled: integer('voting_enabled').notNull().default(1),
    fullyCollaborative: integer('fully_collaborative').notNull().default(0),
    queueLocked: integer('queue_locked').notNull().default(0),
    allowParticipantRemoveOwn: integer('allow_participant_remove_own')
      .notNull()
      .default(1),
    revision: integer('revision').notNull().default(1),
    currentTrackJson: text('current_track_json'),
    playbackPositionMs: integer('playback_position_ms').notNull().default(0),
    isPlaying: integer('is_playing').notNull().default(0),
    playbackUpdatedAt: bigint('playback_updated_at', { mode: 'number' })
      .notNull()
      .default(0),
    playbackSeq: integer('playback_seq').notNull().default(0),
    endedAt: bigint('ended_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_rooms_host_created').on(table.hostUserId, table.createdAt),
    index('idx_rooms_invite_code').on(table.inviteCode),
  ]
);

export const roomMembers = pgTable(
  'room_members',
  {
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinedAt: bigint('joined_at', { mode: 'number' }).notNull(),
    lastSeenAt: bigint('last_seen_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.userId] }),
    index('idx_room_members_user').on(table.userId, table.lastSeenAt),
  ]
);

export const roomQueue = pgTable(
  'room_queue',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    trackId: text('track_id').notNull(),
    trackJson: text('track_json').notNull(),
    addedByUserId: text('added_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addedByName: text('added_by_name').notNull(),
    moodId: text('mood_id'),
    position: integer('position').notNull(),
    status: text('status').notNull().default('queued'),
    approvedByUserId: text('approved_by_user_id'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull().default(0),
  },
  (table) => [
    index('idx_room_queue_room_status_pos').on(
      table.roomId,
      table.status,
      table.position,
      table.createdAt
    ),
  ]
);

export const roomVotes = pgTable(
  'room_votes',
  {
    queueItemId: text('queue_item_id')
      .notNull()
      .references(() => roomQueue.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    vote: integer('vote').notNull().default(1),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.queueItemId, table.userId] })]
);

export const roomActivity = pgTable(
  'room_activity',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    actorUserId: text('actor_user_id').notNull(),
    actorName: text('actor_name').notNull(),
    actionType: text('action_type').notNull(),
    summary: text('summary').notNull(),
    targetTrackTitle: text('target_track_title'),
    revision: integer('revision').notNull().default(1),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_room_activity_room_created').on(table.roomId, table.createdAt),
  ]
);

export const localTracks = pgTable(
  'local_tracks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storageProvider: text('storage_provider').notNull(),
    storageKey: text('storage_key').notNull(),
    audioMimeType: text('audio_mime_type').notNull().default('audio/mpeg'),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    originalFilename: text('original_filename').notNull(),
    durationSec: integer('duration_sec').notNull().default(0),
    title: text('title').notNull(),
    artistName: text('artist_name').notNull(),
    albumTitle: text('album_title').notNull().default(''),
    releaseYear: integer('release_year'),
    trackNumber: integer('track_number'),
    genre: text('genre').notNull().default('Personal Audio'),
    notes: text('notes').notNull().default(''),
    artworkStorageProvider: text('artwork_storage_provider'),
    artworkStorageKey: text('artwork_storage_key'),
    artworkMimeType: text('artwork_mime_type'),
    artworkUpdatedAt: bigint('artwork_updated_at', { mode: 'number' })
      .notNull()
      .default(0),
    spotifyArtistId: text('spotify_artist_id'),
    spotifyArtistName: text('spotify_artist_name'),
    spotifyArtistImageUrl: text('spotify_artist_image_url'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_local_tracks_user_created').on(table.userId, table.createdAt),
    index('idx_local_tracks_user_sha').on(table.userId, table.sha256),
  ]
);

export const followedPodcasts = pgTable(
  'followed_podcasts',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    podcastId: text('podcast_id').notNull(),
    feedUrl: text('feed_url').notNull(),
    title: text('title').notNull(),
    publisher: text('publisher').notNull().default(''),
    artwork: text('artwork').notNull().default(''),
    description: text('description').notNull().default(''),
    categoriesJson: text('categories_json').notNull().default('[]'),
    language: text('language'),
    episodeCount: integer('episode_count'),
    followedAt: bigint('followed_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.podcastId] }),
    index('idx_followed_podcasts_user_at').on(table.userId, table.followedAt),
  ]
);

export const savedEpisodes = pgTable(
  'saved_episodes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    episodeId: text('episode_id').notNull(),
    podcastId: text('podcast_id').notNull(),
    podcastTitle: text('podcast_title').notNull(),
    publisher: text('publisher').notNull().default(''),
    feedUrl: text('feed_url').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    artwork: text('artwork').notNull().default(''),
    enclosureUrl: text('enclosure_url').notNull(),
    durationSec: integer('duration_sec').notNull().default(0),
    publishedAt: bigint('published_at', { mode: 'number' }),
    savedAt: bigint('saved_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.episodeId] }),
    index('idx_saved_episodes_user_at').on(table.userId, table.savedAt),
  ]
);

export const episodeProgress = pgTable(
  'episode_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    episodeId: text('episode_id').notNull(),
    podcastId: text('podcast_id').notNull(),
    podcastTitle: text('podcast_title').notNull(),
    episodeTitle: text('episode_title').notNull(),
    artwork: text('artwork').notNull().default(''),
    enclosureUrl: text('enclosure_url').notNull().default(''),
    feedUrl: text('feed_url').notNull().default(''),
    positionSec: integer('position_sec').notNull().default(0),
    durationSec: integer('duration_sec').notNull().default(0),
    completionPct: integer('completion_pct').notNull().default(0),
    completed: integer('completed').notNull().default(0),
    lastPlayedAt: bigint('last_played_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.episodeId] }),
    index('idx_episode_progress_user_last').on(table.userId, table.lastPlayedAt),
  ]
);

export const podcastListeningEvents = pgTable(
  'podcast_listening_events',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    podcastId: text('podcast_id').notNull(),
    podcastTitle: text('podcast_title').notNull(),
    publisher: text('publisher').notNull().default(''),
    episodeId: text('episode_id').notNull(),
    episodeTitle: text('episode_title').notNull(),
    artwork: text('artwork').notNull().default(''),
    listenedMs: integer('listened_ms').notNull(),
    episodeDurationMs: integer('episode_duration_ms').notNull().default(0),
    startedAt: bigint('started_at', { mode: 'number' }).notNull(),
    endedAt: bigint('ended_at', { mode: 'number' }).notNull(),
    dayKey: text('day_key').notNull(),
    hourOfDay: integer('hour_of_day').notNull(),
    sessionNonce: text('session_nonce').notNull(),
    isNewPlay: integer('is_new_play').notNull().default(1),
  },
  (table) => [
    uniqueIndex('idx_podcast_events_nonce').on(table.userId, table.sessionNonce),
    index('idx_podcast_events_user_ended').on(table.userId, table.endedAt),
  ]
);

export const podcastVideoCache = pgTable(
  'podcast_video_cache',
  {
    cacheKey: text('cache_key').primaryKey(),
    episodeId: text('episode_id').notNull(),
    podcastId: text('podcast_id').notNull().default(''),
    podcastTitle: text('podcast_title').notNull().default(''),
    episodeTitle: text('episode_title').notNull().default(''),
    status: text('status').notNull().default('unchecked'),
    payloadJson: text('payload_json').notNull(),
    matchedVideoId: text('matched_video_id'),
    sourceType: text('source_type'),
    verifiedAt: bigint('verified_at', { mode: 'number' }).notNull(),
    expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_podcast_video_cache_ep').on(table.episodeId),
    index('idx_podcast_video_cache_exp').on(table.expiresAt),
  ]
);

export const appConfig = pgTable('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const trackRatings = pgTable(
  'track_ratings',
  {
    id: text('id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    canonicalTrackKey: text('canonical_track_key').notNull(),
    providerSource: text('provider_source').notNull().default('spotify'),
    spotifyTrackId: text('spotify_track_id'),
    isrc: text('isrc'),
    trackTitle: text('track_title').notNull(),
    artistId: text('artist_id').notNull().default(''),
    artistName: text('artist_name').notNull(),
    artistsJson: text('artists_json').notNull().default('[]'),
    canonicalAlbumKey: text('canonical_album_key'),
    spotifyAlbumId: text('spotify_album_id'),
    albumTitle: text('album_title').notNull().default(''),
    albumArtwork: text('album_artwork').notNull().default(''),
    albumReleaseDate: text('album_release_date').notNull().default(''),
    albumTotalTracks: integer('album_total_tracks'),
    discNumber: integer('disc_number').notNull().default(1),
    trackNumber: integer('track_number').notNull().default(1),
    durationSec: integer('duration_sec').notNull().default(0),
    ratingTenths: integer('rating_tenths').notNull(),
    trackSnapshotJson: text('track_snapshot_json'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.canonicalTrackKey] }),
    index('idx_track_ratings_user_updated').on(table.userId, table.updatedAt),
    index('idx_track_ratings_user_album').on(
      table.userId,
      table.canonicalAlbumKey
    ),
    index('idx_track_ratings_user_artist').on(table.userId, table.artistId),
  ]
);

export const rankingAlbumCatalog = pgTable(
  'ranking_album_catalog',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    canonicalAlbumKey: text('canonical_album_key').notNull(),
    spotifyAlbumId: text('spotify_album_id'),
    title: text('title').notNull(),
    editionLabel: text('edition_label').notNull().default(''),
    artistId: text('artist_id').notNull().default(''),
    artistName: text('artist_name').notNull(),
    artwork: text('artwork').notNull().default(''),
    releaseDate: text('release_date').notNull().default(''),
    totalTracks: integer('total_tracks').notNull().default(0),
    trackKeysJson: text('track_keys_json').notNull().default('[]'),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.canonicalAlbumKey] }),
    index('idx_ranking_album_catalog_user_updated').on(
      table.userId,
      table.updatedAt
    ),
  ]
);

export const rankingPreferences = pgTable('ranking_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  activeTab: text('active_tab').notNull().default('albums'),
  albumsLayout: text('albums_layout').notNull().default('grid'),
  albumsPrefsJson: text('albums_prefs_json').notNull().default('{}'),
  songsPrefsJson: text('songs_prefs_json').notNull().default('{}'),
  extendedPrefsJson: text('extended_prefs_json').notNull().default('{}'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const trackRatingHistory = pgTable(
  'track_rating_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    canonicalTrackKey: text('canonical_track_key').notNull(),
    canonicalAlbumKey: text('canonical_album_key'),
    trackTitle: text('track_title').notNull(),
    artistName: text('artist_name').notNull(),
    albumTitle: text('album_title').notNull().default(''),
    albumArtwork: text('album_artwork').notNull().default(''),
    previousTenths: integer('previous_tenths'),
    newTenths: integer('new_tenths'),
    actionType: text('action_type').notNull().default('update'),
    changedAt: bigint('changed_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('idx_track_rating_history_user_changed').on(
      table.userId,
      table.changedAt
    ),
    index('idx_track_rating_history_user_album').on(
      table.userId,
      table.canonicalAlbumKey,
      table.changedAt
    ),
  ]
);

export const rankingReviews = pgTable(
  'ranking_reviews',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    canonicalEntityKey: text('canonical_entity_key').notNull(),
    title: text('title').notNull().default(''),
    artistName: text('artist_name').notNull().default(''),
    artwork: text('artwork').notNull().default(''),
    shortReview: text('short_review').notNull().default(''),
    longNotes: text('long_notes').notNull().default(''),
    favoriteMoments: text('favorite_moments').notNull().default(''),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.entityType, table.canonicalEntityKey],
    }),
    index('idx_ranking_reviews_user_updated').on(table.userId, table.updatedAt),
  ]
);

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  avatar: one(userAvatars, {
    fields: [users.id],
    references: [userAvatars.userId],
  }),
  state: one(userState, {
    fields: [users.id],
    references: [userState.userId],
  }),
  spotifyConnection: one(spotifyConnections, {
    fields: [users.id],
    references: [spotifyConnections.userId],
  }),
  moodPreferences: one(moodPreferences, {
    fields: [users.id],
    references: [moodPreferences.userId],
  }),
  rankingPreferences: one(rankingPreferences, {
    fields: [users.id],
    references: [rankingPreferences.userId],
  }),
  sessions: many(userSessions),
  listeningEvents: many(listeningEvents),
  playlistUsage: many(playlistUsage),
  moodFeedback: many(moodFeedback),
  hostedRooms: many(rooms),
  roomMemberships: many(roomMembers),
  localTracks: many(localTracks),
  followedPodcasts: many(followedPodcasts),
  savedEpisodes: many(savedEpisodes),
  episodeProgress: many(episodeProgress),
  podcastListeningEvents: many(podcastListeningEvents),
  trackRatings: many(trackRatings),
  rankingAlbumCatalog: many(rankingAlbumCatalog),
  trackRatingHistory: many(trackRatingHistory),
  rankingReviews: many(rankingReviews),
}));

export const roomsRelations = relations(rooms, ({ one, many }) => ({
  host: one(users, {
    fields: [rooms.hostUserId],
    references: [users.id],
  }),
  members: many(roomMembers),
  queue: many(roomQueue),
  activity: many(roomActivity),
}));

export const roomQueueRelations = relations(roomQueue, ({ one, many }) => ({
  room: one(rooms, {
    fields: [roomQueue.roomId],
    references: [rooms.id],
  }),
  votes: many(roomVotes),
}));
