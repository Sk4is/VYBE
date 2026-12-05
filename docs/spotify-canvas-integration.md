# VYBE — song-specific video backgrounds (experimental)

## Product decision

Only a **real video belonging to the current song** (official Canvas or authorized official music video) may be displayed. If no verified, playable video is available, animate the song's **real album artwork**. No YouTube iframe, stock footage, generic thematic clips, or invented music video matches.

## Current implementation

- `src/components/SpotifyCanvasBackground.tsx` renders a silent, muted, looping HTML5 video in the background. The video is only shown once playback starts; the artwork remains visible during loading and on errors or stalls.
- The fallback uses the actual `Track.artwork` with subtle movement and blurred backdrop. Motion respects the OS reduced-motion preference.
- `src/services/authorizedCanvasProvider.ts` requests candidates by Spotify track ID, optional ISRC, title, artist, album and duration. It scores matches, rejects conflicting metadata and ambiguous ties, and caches successful matches.
- The optional endpoint is **not configured by default**. Therefore the application currently falls back to animated artwork for Spotify tracks unless an authorized provider is configured.
- The Spotify SDK controls the audio independently; the decorative video does not modify `Track.videoUrl`, which is reserved for local playback.

## Authorized provider contract

Set `VITE_AUTHORIZED_CANVAS_ENDPOINT` to an HTTPS endpoint operated with permission to distribute or display the corresponding videos. This environment variable is PUBLIC CLIENT CONFIGURATION, not a secret.

Example request:

```text
GET https://your-video-service.example/lookup?trackId=0123456789ABCDEFGHIJKL&title=Red+Roses&artist=Lil+Skies&album=Life+of+a+Dark+Rose&durationMs=242000
```

Preferred response (each candidate must refer to the **actual recording**, not a visually related clip):

```json
{
  "candidates": [
    {
      "videoUrl": "https://your-authorized-host.example/videos/red-roses.mp4",
      "title": "Red Roses",
      "artist": "Lil Skies",
      "album": "Life of a Dark Rose",
      "durationMs": 242000
    }
  ]
}
```

The previous response shape `{"videoUrl":"https://..."}` is still accepted for a request with a valid Spotify ID; it is treated as a trusted exact-ID response from the authorized provider.

The service must support browser CORS, HTTPS media URLs and a compatible HTML5 video codec. It must not require private Spotify credentials in the browser.

## Automated checks

The GitHub Actions workflow runs:

1. `npm install --no-audit --no-fund`
2. `npm run lint`
3. `npx tsx --test tests/canvas-matching.test.ts`
4. `npm run build`

The tests cover exact ID, ISRC, normalized title/artist, wrong artist, wrong album, duration mismatch, and conflicting ID metadata. These tests validate matching logic, **not the availability of original Spotify Canvas files**.

## Manual acceptance checks (not yet completed)

- Desktop 16:9 and mobile portrait: video fills the stage behind lyrics, clock and controls.
- A song with no licensed video shows its own animated cover.
- An authorized playable MP4 starts muted, loops, and fades in only after playback begins.
- Unplayable MP4 / CORS / network failure keeps the artwork visible.
- Switching tracks never shows the previous song's video.
- Spotify playback, queue, local audio and local videos continue normally.
- Reduced-motion setting disables artwork animation.

## Limitations

Spotify's public Web API does not expose Canvas URLs. This branch does **not** call Spotify private endpoints, scrape videos, or request `sp_dc` cookies. Name matching identifies a song but cannot create a video source. Not every track has an original Canvas or an available licensed music-video file.

**Do not merge until the latest CI is green and browser acceptance checks are completed.**

## External licensed video provider (server-side)

The VYBE server now supports an optional partner endpoint via environment variables:

- `VYBE_LICENSED_VIDEO_LOOKUP_URL`: HTTPS URL of a licensed video catalogue adapter.
- `VYBE_LICENSED_VIDEO_API_TOKEN`: optional server-only bearer token.

The endpoint must accept query parameters `trackId`, `isrc`, `title`, `artist`, and `album`, and respond with `{"candidates":[{"videoUrl":"https://cdn.example/authorized-loop.mp4","trackId":"...","isrc":"...","title":"...","artist":"..."}]}`.

Only configure a partner after confirming its contract explicitly permits muted, looping, UI-free background playback. Do not configure YouTube embeds, Apple Music promotional previews, Spotify private endpoints, or a provider that only licenses audio. Provider secrets must never use `VITE_` variables. Without a configured provider, the animated artwork remains the default. A successful build does not verify video rights or actual coverage.

**Status:** partner adapter implemented, but no licensed video partner credentials or actual matching video have been supplied or verified.

## Local automatic discovery (experimental, opt-in)

The server has an experimental HTML-based Canvas Downloader discovery path, keyed by the exact Spotify track ID. It runs only for requests made to `localhost` or `127.0.0.1`, only if both `VYBE_CANVAS_DOWNLOADER_ENABLED=true` and `VYBE_CANVAS_DOWNLOADER_PERMISSION_CONFIRMED=true` are set, and only if no authorized catalogue or partner video was found. The permission flag is an explicit declaration that you have verified permission; personal use alone does not establish that permission.

The flower video is a separate smoke test, controlled by `VYBE_CANVAS_DEMO_ENABLED=true`, and only maps to the Creeping test track. Disable that flag to avoid overriding discovery for that song.

This is not a Spotify-supported API and can fail if the third-party website changes, blocks requests, or lacks a Canvas. The code does not upload or redistribute video files, but playing third-party videos can still require authorization. Never enable the discovery route on a public deployment.
