# VYBE Desktop — isolated experimental track

Branch: `feature/vybe-desktop-experiments`. This document is intentionally isolated from production code.

## Non-negotiable safety boundaries
- Never write to `main`, merge into `main`, deploy, or modify the production database.
- Do not delete Spotify OAuth, Spotify Web API, Spotify Web Playback SDK, or any existing UI functionality.
- Do not embed Spotify credentials, Neon DATABASE_URL, cookies, or production secrets in the desktop app.
- Use separate development credentials/database branches before runtime tests.

## Verified code inspection (2026-12-18)
- `package.json`: React 19, Vite 8, TypeScript 7, Express backend; no Tauri dependencies yet.
- `src/services/spotifyProvider.ts`: Spotify status, catalog and remote-control client; includes subscription tier/capability handling.
- `src/services/spotifyWebPlayback.ts`: Spotify Web Playback SDK controller and DRM/Premium-related errors.
- `server/spotifyGateway.ts`: server interface for search, artist/album metadata, playlists and library.
- `src/context/VybeContext.tsx`: central playback state imports Spotify services and SDK. Avoid invasive edits until adapters are proven.

## Experimental milestones
1. Add a standalone Windows media-session probe (GSMTC) in an isolated desktop prototype, without wiring into existing VYBE state.
2. On Windows, test Spotify Free and Premium separately: track/artist/artwork, play/pause, skip, position, advertisements and app restart. Record actual observed results.
3. Investigate permitted Spotify search and track-selection pathways separately. GSMTC **does not** offer Spotify catalog search or arbitrary play-by-ID.
4. Only after tests, define a provider adapter with capability flags and add an opt-in experimental mode.
5. Regression-check Rankings, Replay, Canvas, Cinema, lyrics, podcasts, account hydration and playlists before considering any migration.

## Status
Documentation and repository inspection only. No desktop executable, native runtime tests, API replacement, or feature parity has yet been implemented or verified.
