# Canvas in Google AI Studio: deployment checklist

The Canvas renderer is installed in VYBE, but it does not itself provide Spotify Canvas media.
A Spotify Premium login does not authorize redistribution of Spotify Canvas clips.

## Why the existing main can show only the animated background

The frontend calls `/api/canvas/lookup` by default. This is an Express route in
`server.ts`. If the Google AI Studio preview or deployment does not run that
Express server, the endpoint can return 404 or the HTML SPA shell instead of JSON.
Even when Express is running, the curated catalogue is empty by default. The
experimental third-party Canvas discovery is intentionally restricted to
localhost and is not a production source.

## Deployment paths

**A. Same-origin Express:** deploy VYBE with `server.ts` serving the SPA and
`/api/canvas/lookup`. Supply a catalogue containing only media you have rights
to play as an ambient background, or configure the server-side licensed partner
environment variables `VYBE_LICENSED_VIDEO_LOOKUP_URL` and
`VYBE_LICENSED_VIDEO_API_TOKEN`.

**B. Static/AI Studio preview:** run a separate authorized HTTPS lookup service
with appropriate CORS permissions and set
`VITE_AUTHORIZED_CANVAS_ENDPOINT=https://your-authorized-service.example/lookup`
at build time. The frontend expects either
`{ "candidates": [{ "trackId": "...", "videoUrl": "https://..." }] }`
or `{ "videoUrl": "https://..." }` for exact-ID queries. The server must
validate access and licensing. Never put provider secrets in `VITE_*` variables.

## Verify

1. Play a Spotify track in **Lienzo + Letras**.
2. When no video appears, click **Canvas · Sin vídeo · Diagnóstico** in the top-right.
3. `endpoint-unavailable` means the backend route is not deployed; `not-found`
   means the endpoint answered but no authorized clip matched; `network-error`
   suggests network/CORS/service failure.
4. Verify the browser Network request to `/api/canvas/lookup` or the configured
   endpoint returns JSON, not the SPA HTML.
5. Test a licensed clip for the exact Spotify track ID; then test a track without
   a clip and confirm the original reactive background stays visible.

Do not turn on the experimental Canvas Downloader in a public deployment without
appropriate permissions. This branch does not enable it or modify unrelated
music playback, library, queue, or lyrics functionality.

## Static fallback implemented

When the default Express `/api/canvas/lookup` has no matching candidates, is missing (404/405),
returns SPA HTML rather than the expected JSON, or cannot be reached,
the frontend now checks `/canvas-catalog.json`. Vite copies
`public/canvas-catalog.json` into the built site. This lets a static
AI Studio deployment display track-matched videos **without an Express
server**, provided that authorized MP4 URLs have been added to the catalog.

The static catalog currently contains five exact Spotify Track ID to Canvas MP4
URL mappings previously verified in local testing. These are externally hosted
Spotify media URLs, not copied or rehosted video files. Their continued
availability, browser playback in Google AI Studio, and permission for public
use have **not** been verified. Do not treat successful local playback as
proof of a license. Tracks without a match continue to use the reactive
background. The diagnostic distinguishes a missing backend from a working-but-
empty lookup.
