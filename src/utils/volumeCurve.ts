/**
 * Maps a normalized UI slider volume (0..1) into a perceptually balanced
 * quadratic audio gain (0..1) for linear playback sinks (Spotify Web Playback SDK,
 * Spotify Connect volume_percent, and HTML5 media elements).
 *
 * Applied strictly ONCE at the audio-output boundary so UI sliders continue
 * representing 0%..100% linearly without double-exponentiation.
 *
 * Reference curve (v^2.2):
 *  -   0% (0.00) -> 0.0000 (completely silent)
 *  -   1% (0.01) -> 0.00004 (extremely quiet)
 *  -   5% (0.05) -> 0.00137 (extremely quiet)
 *  -  10% (0.10) -> 0.00631 (noticeably quieter than 50%)
 *  -  20% (0.20) -> 0.02899 (low listening level)
 *  -  50% (0.50) -> 0.21764 (comfortable intermediate level, ~-13 dB)
 *  - 100% (1.00) -> 1.00000 (maximum output)
 */
export const PERCEPTUAL_VOLUME_EXPONENT = 2.2;

export function clampVolume01(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function toPerceptualGain(linear0to1: number): number {
  const v = clampVolume01(linear0to1);
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return Math.pow(v, PERCEPTUAL_VOLUME_EXPONENT);
}

export function toSpotifyConnectVolumePercent(linear0to1: number): number {
  const v = clampVolume01(linear0to1);
  if (v <= 0) return 0;
  if (v >= 1) return 100;
  return Math.max(1, Math.min(100, Math.round(toPerceptualGain(v) * 100)));
}
