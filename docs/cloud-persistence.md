# VYBE — Cloud Persistence & Multi-User Data Architecture

This document explains how VYBE persists user accounts, profiles, encrypted Spotify credentials, library state, playlists, listening telemetry (VYBE Replay 2.0), mood personalization, and synchronized Listening Rooms across updates, AI Studio republishing, and server restarts.

---

## 1. Database & Authentication Services

- **Primary Managed Database**: **PostgreSQL** via **Neon** (`DATABASE_URL` with TLS enabled, preferred) or **Google Cloud SQL for PostgreSQL** (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` fallback when `DATABASE_URL` is unset), accessed through **Drizzle ORM** (`drizzle-orm/node-postgres` + `pg` connection pool).
- **Production Safety**: In `NODE_ENV=production`, VYBE refuses to silently fall back to local SQLite if PostgreSQL configuration is missing or fails.
- **Authentication**:
  - **VYBE Native Accounts**: Email + scrypt-hashed password + 256-bit backup recovery key + signed HTTP-only session cookies (`vybe_sid`) stored in the `user_sessions` table.
  - **Direct Google OAuth 2.0 (PKCE)**: Server-side Authorization Code Flow with PKCE, `state`/`nonce` validation, cryptographic Google ID token verification via Google JWKS, and secure linking to existing `users` records (`uid` unique column + `auth_provider`).
  - **Per-User Spotify OAuth**: Encrypted Spotify access/refresh tokens (`spotify_connections`) scoped strictly to each authenticated VYBE `user_id` via AES-256-GCM.

---

## 2. Environment Variables

### Preferred Managed PostgreSQL (Neon / PostgreSQL)
| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Preferred server-only PostgreSQL connection string (used with TLS enabled when present, overriding `SQL_*` variables) |

### Cloud SQL Fallback Variables (used only when `DATABASE_URL` is absent)
| Variable | Purpose |
| --- | --- |
| `SQL_HOST` | Cloud SQL PostgreSQL host / socket address |
| `SQL_USER` | Application PostgreSQL runtime user |
| `SQL_PASSWORD` | Application PostgreSQL runtime password |
| `SQL_DB_NAME` | PostgreSQL database name |
| `SQL_ADMIN_USER` | Schema management user (used by `drizzle-kit` / schema sync) |
| `SQL_ADMIN_PASSWORD` | Schema management password |

### Application variables (declared in `.env.example`)
| Variable | Purpose |
| --- | --- |
| `APP_URL` | Canonical public app origin |
| `DATABASE_URL` | Optional placeholder for Neon/PostgreSQL connection string (set via Secrets/env, never committed) |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Web Client Secret (server-only) |
| `GOOGLE_REDIRECT_URI` | Optional explicit Google OAuth callback URL (`https://vybe-music-player.ai.studio/api/auth/google/callback`) |
| `SPOTIFY_CLIENT_ID` | Spotify OAuth application Client ID |
| `SPOTIFY_CLIENT_SECRET` | Spotify OAuth Client Secret (server-only) |
| `SPOTIFY_REDIRECT_URI` | Spotify OAuth callback URL |
| `VYBE_SESSION_SECRET` | Optional override for HMAC cookie signing (auto-generated & persisted in `app_config` if unset) |
| `VYBE_TOKEN_ENCRYPTION_KEY` | Optional override for AES-256-GCM Spotify token encryption (auto-generated & persisted in `app_config` if unset) |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Optional transactional email password resets |

---

## 3. Configuration Files

- `/src/db/schema.ts` — Authoritative PostgreSQL Drizzle schema (17 relational tables with foreign keys, cascade deletes, and query indexes).
- `/src/db/config.ts` — Shared server-side connection resolver (`DATABASE_URL` over TLS preferred -> `SQL_*` Cloud SQL fallback -> `none`).
- `/src/db/index.ts` — Singleton lazy `pg.Pool` + Drizzle client using `/src/db/config.ts`, with development-only SQLite fallback (disabled in production).
- `/src/db/drizzle.config.ts` — Drizzle Kit schema configuration targeting the exact same database selected by `/src/db/config.ts` (`public` schema).
- `/server/db.ts` — Re-exports Drizzle client/tables and provides `ensureLegacySqliteImportedOnce()`.
- `/server/googleOAuth.ts` — Direct Google OAuth 2.0 PKCE URL builder, token exchanger, and JWKS cryptographic ID token verifier.

---

## 4. User Data Storage & Legacy SQLite Migration

All persistent user data lives in PostgreSQL tables under `public`:

- **Identity & Auth**: `users`, `user_avatars`, `user_sessions`, `password_resets`, `google_pending_auth`, `app_config`
- **Spotify OAuth**: `spotify_connections`, `spotify_pending_auth`
- **Library & Customization**: `user_state` (settings, favorites, saved albums, playlists, lyric & metadata overrides, track metadata cache), `playlist_usage`
- **VYBE Replay 2.0**: `listening_events` (deduplicated per-user playback events with `session_nonce`, timestamps, `day_key`, `hour_of_day`, `listened_ms`, and sanitized genres)
- **Mood Engine**: `mood_preferences`, `mood_feedback`
- **VYBE Rooms**: `rooms`, `room_members`, `room_queue`, `room_votes`

### Legacy SQLite One-Time Importer
`ensureLegacySqliteImportedOnce()` checks whether a legacy local SQLite file exists (`VYBE_SQLITE_MIGRATE_PATH`, `VYBE_DB_PATH`, or `.vybe-cache/vybe.db`) and safely copies `users`, `user_state`, and `listening_events` into PostgreSQL using `ON CONFLICT DO NOTHING`. Existing PostgreSQL records are never overwritten or truncated.

---

## 5. Why Data Survives Republishing, Updates & Restarts

1. **External Managed Storage**: All rows live inside Cloud SQL PostgreSQL (`ai-studio-f1aaf28d`), outside the ephemeral container filesystem. Replacing or rebuilding the app container does not touch database volumes.
2. **Persistent Encryption & Session Keys**: If `VYBE_TOKEN_ENCRYPTION_KEY` or `VYBE_SESSION_SECRET` are not explicitly pinned in environment secrets, `/server/crypto.ts` stores the generated key once in the PostgreSQL `app_config` table (`onConflictDoNothing`), ensuring encrypted Spotify refresh tokens and existing user sessions remain valid across server restarts and redeployments.
3. **Strict Multi-User Isolation**: Every query filters by authenticated `userId` derived from the verified `vybe_session` cookie (backed by `user_sessions`). Avatar reads check either self-ownership or shared membership in a VYBE Room.

---

## 6. Backup & User Data Export Strategy

- **Cloud SQL Automated Backups**: Cloud SQL provides automated daily snapshots and point-in-time recovery at the GCP instance level (`ai-studio-f1aaf28d`).
- **Self-Service User Export**: Authenticated users can download a complete JSON archive of their profile, Spotify connection status, settings, favorites, saved albums, playlists, overrides, and listening history from Account Settings via `GET /api/account/export`.
- **Self-Service Account Deletion**: Users can permanently delete their account and cascade-remove all owned rows via `DELETE /api/account`.

---

## 7. Safe Schema Migration Workflow

1. Edit `/src/db/schema.ts` with additive, backwards-compatible changes (new tables, nullable columns, or defaults; avoid destructive column/table drops).
2. Apply schema updates safely via Drizzle Kit (`npx drizzle-kit push --config=src/db/drizzle.config.ts`) or the Cloud SQL schema update tool.
3. Keep legacy migration helpers (`ensureLegacySqliteImportedOnce`) idempotent so re-running never duplicates or resets user data.

---

## 8. Post-Publish Verification Checklist

After deploying or republishing VYBE:

1. **Health & Readiness**: Call `GET /api/health` and `GET /api/diagnostics` and confirm HTTP `200` with `ok: true`.
2. **Account Persistence**: Sign up or sign in (Email/Password or Google), update a profile or theme setting, and confirm `GET /api/auth/me` and `GET /api/user/data` reflect the change.
3. **Replay Telemetry**: Play a track for >10 seconds and confirm `GET /api/replay/summary?range=30d` updates live without listing `"spotify"` as a music genre.
4. **Restart Durability**: Restart the server or redeploy, then re-verify `GET /api/auth/me`, `GET /api/user/data`, and `GET /api/replay/summary` return the exact persisted records.
