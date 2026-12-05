# VYBE: dynamic Spotify Canvas lookup for a private deployment

VYBE's original local Canvas implementation automatically discovers a video
for each Spotify track ID via Canvas Downloader. It does **not** rely on a
handwritten song-to-video catalogue. The optional static catalogue remains
empty.

## Running the dynamic lookup

The same experimental lookup is now available from an Express deployment
running on a non-local host. Set this **server-side** environment variable:

```env
VYBE_CANVAS_DOWNLOADER_ENABLED=true
```

The VYBE browser calls `GET /api/canvas/lookup?trackId=...&title=...&artist=...`.
The Express server requests the Canvas Downloader page for that track,
extracts a single matching MP4 URL and returns a candidate for the existing
Canvas renderer. Results are cached for one hour. If no video is found, the
original reactive visualizer remains visible. This does not change Spotify
OAuth, audio playback, lyrics, queues or playlists.

## Important deployment distinction

The dynamic lookup **requires the Express backend** from `server.ts` to
actually run. A static Google AI Studio preview or published static site may
serve only frontend assets; setting the environment variable in that case
cannot activate the server route.

To confirm the backend is present, open `/api/health` on the deployed
origin and expect JSON with `ok: true`. Then check
`/api/canvas/lookup?trackId=6hxWB5a6jxTmi9etW4Iw62&title=girls&artist=Lil%20Peep`
while the opt-in environment variable is enabled. If the route is absent,
run the Express backend on a private server and point the frontend to an
authorized HTTPS API endpoint using `VITE_AUTHORIZED_CANVAS_ENDPOINT` with
appropriate CORS settings. A static-only frontend cannot scrape HTML from
Canvas Downloader directly and reliably.

Keep the instance private and access-controlled. This feature is
experimental; access to a downloadable Spotify-hosted MP4 does not itself
establish permission for reuse, and provider terms should be checked.

## Visual checks

Select Lienzo + Letras while playing Spotify audio. When a Canvas loads,
the five desktop layouts (Original, Lateral, Difuso, Escenario, Fullscreen)
appear. When none loads, the background remains the original visualizer and
the diagnostic control explains whether the backend is missing, unreachable,
or returned no match.
