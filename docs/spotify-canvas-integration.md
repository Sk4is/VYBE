# Spotify Canvas background integration (experimental)

This branch adds an **isolated silent video background** for Spotify tracks. It does not retrieve original Spotify Canvas videos by itself.

## What is implemented

- `src/components/SpotifyCanvasBackground.tsx` plays a muted, looping HTML5 video behind the UI.
- `src/services/authorizedCanvasProvider.ts` resolves a Spotify track ID through an optional authorized HTTPS endpoint.
- Spotify Web Playback SDK and local media playback remain independent. In particular, Spotify Canvas URLs are **not** stored in `Track.videoUrl`, which is reserved for local media playback.
- The existing visualizer remains available when a Canvas video cannot be retrieved.

## Provider contract

Set `VITE_AUTHORIZED_CANVAS_ENDPOINT` to an HTTPS endpoint under your control, with permission to supply the video URLs. The client sends a GET request with `trackId=<Spotify track ID>`. Example response:

```json
{"videoUrl":"https://your-authorized-video-host.example/loop.mp4"}
```

The endpoint must allow requests from the deployed VYBE origin (CORS). The URL must be playable in a browser and served with an appropriate video MIME type. This is a **public client configuration**, not a secret.

## Security and Spotify restrictions

- Spotify's public Web API does not expose Canvas URLs.
- This branch does **not** integrate private Spotify endpoints or collect Spotify session cookies (`sp_dc`).
- Do not put credentials, session cookies, API secrets, or authorization tokens into `VITE_*` environment variables, client code, GitHub commits, or untrusted services.
- Third-party reverse-engineered Canvas projects are not automatically authorized providers. Confirm licensing, rights, Spotify terms, and operational reliability before enabling one.
- Not every Spotify track has a Canvas. Availability can vary by track and region.

## Validation checklist

1. Run `npm install`, `npm run lint`, and `npm run build`.
2. Without `VITE_AUTHORIZED_CANVAS_ENDPOINT`, verify Spotify audio and existing visuals still work.
3. With an authorized test endpoint returning a licensed video, play a Spotify track in video-background mode.
4. Verify the video loops silently, is behind lyrics/clock, and cannot control playback.
5. Skip tracks quickly and verify stale video URLs are never displayed.
6. Verify local video/audio playback still works.
7. Test a track without an available video, malformed URLs, CORS errors, and unavailable provider.
8. Test browser autoplay and reduced-motion behavior.

**Status:** Foundation only. End-to-end original Spotify Canvas retrieval is not implemented or verified.
