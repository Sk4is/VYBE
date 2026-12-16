import type { Track } from '../types/music';
import type { ComputedAlbumRanking } from './rankingsLogic';
import { getRatingColorSpec } from './ratingColors';
import {
  easeOutCubic,
  easeOutQuart,
  type ShowcaseTrackItem,
} from './rankingsExtendedLogic';

export const VIDEO_EXPORT_DURATION_MS = 15_000;
export const VIDEO_EXPORT_TARGET_FPS = 30;
export const VIDEO_EXPORT_TOTAL_FRAMES = Math.round(
  (VIDEO_EXPORT_DURATION_MS / 1000) * VIDEO_EXPORT_TARGET_FPS
); // 450 frames

export type VideoExportStageId = 'intro' | 'reveal' | 'presentation' | 'settle';

export interface VideoExportTimelineState {
  elapsedMs: number;
  durationMs: number;
  progress: number;
  stage: VideoExportStageId;
  backdropAlpha: number;
  backdropZoom: number;
  headerAlpha: number;
  headerTranslateY: number;
  scoreProgress: number;
  counterText: string;
  animatedScore: number | null;
  categoryAlpha: number;
  compositionAlpha: number;
  tracklistAlpha: number;
  highlightsAlpha: number;
  ambientGlowPulse: number;
  settleEmphasis: number;
  brandingAlpha: number;
  speakerWavesActive: boolean;
  speakerPhase: number;
}

export interface VideoAudioEligibility {
  eligible: boolean;
  audioUrl: string | null;
  sourceKind: 'local-owned' | 'spotify-restricted' | 'external-restricted' | 'none';
  reasonCode:
    | 'local-owned'
    | 'spotify-stream-restricted'
    | 'external-stream-restricted'
    | 'no-audio-source';
  resolvedTrackId: string | null;
  highlightStartSec: number | null;
  durationSec: number;
}

export interface HighestRatedSelectionResult {
  track: ShowcaseTrackItem | null;
  maxRatingTenths: number | null;
  tiedTracks: ShowcaseTrackItem[];
  wasTieBrokenRandomly: boolean;
}

export interface VideoExportPerformanceMetrics {
  framesRendered: number;
  targetFrames: number;
  elapsedMs: number;
  effectiveFps: number;
  avgFrameIntervalMs: number;
  p95FrameIntervalMs: number;
  maxFrameIntervalMs: number;
  width: number;
  height: number;
  mimeType: string;
  fileSizeBytes: number;
  hasAudioTrack: boolean;
  audioSourceKind: VideoAudioEligibility['sourceKind'];
  audioTrackTitle: string | null;
}

/**
 * Selects the track for the 15s showcase video exclusively from persisted ratings:
 * 1. Considers only rated tracks on the album (never weighted by play/listening counts).
 * 2. Finds the maximum ratingTenths score.
 * 3. Collects every track tied at that maximum rating.
 * 4. Picks the sole winner or chooses uniformly at random among tied tracks.
 */
export function selectHighestRatedTrackForExport(
  tracks: ShowcaseTrackItem[],
  rng: () => number = Math.random
): HighestRatedSelectionResult {
  const rated = tracks.filter(
    (tr) =>
      tr.rated &&
      typeof tr.ratingTenths === 'number' &&
      Number.isFinite(tr.ratingTenths)
  );

  if (rated.length === 0) {
    return {
      track: null,
      maxRatingTenths: null,
      tiedTracks: [],
      wasTieBrokenRandomly: false,
    };
  }

  let maxTenths = -1;
  for (const tr of rated) {
    if ((tr.ratingTenths ?? -1) > maxTenths) {
      maxTenths = tr.ratingTenths ?? -1;
    }
  }

  const tiedTracks = rated.filter((tr) => tr.ratingTenths === maxTenths);
  if (tiedTracks.length === 1) {
    return {
      track: tiedTracks[0],
      maxRatingTenths: maxTenths,
      tiedTracks,
      wasTieBrokenRandomly: false,
    };
  }

  const rawRand = rng();
  const safeRand = Number.isFinite(rawRand)
    ? Math.max(0, Math.min(0.9999999, rawRand))
    : 0;
  const chosenIdx = Math.floor(safeRand * tiedTracks.length);

  return {
    track: tiedTracks[chosenIdx] ?? tiedTracks[0],
    maxRatingTenths: maxTenths,
    tiedTracks,
    wasTieBrokenRandomly: true,
  };
}

function isOwnedLocalAudioUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/api/local-tracks/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:audio/')
  );
}

function normalizeLookupText(value: string | null | undefined): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function resolveTrackStoreMatch(
  track: ShowcaseTrackItem,
  localAudioTracks: Track[],
  getTrackById?: (id: string) => Track | undefined
): Track | undefined {
  const snap = (track.trackSnapshot || {}) as Record<string, unknown>;
  const snapId = typeof snap.id === 'string' ? snap.id : '';
  const snapLocalId = typeof snap.localTrackId === 'string' ? snap.localTrackId : '';
  const snapSha = typeof snap.sha256 === 'string' ? snap.sha256 : '';

  if (getTrackById) {
    for (const candidateId of [snapLocalId, snapId, track.canonicalTrackKey]) {
      if (!candidateId) continue;
      const found = getTrackById(candidateId);
      if (found) return found;
    }
  }

  const targetTitle = normalizeLookupText(track.title);
  const targetArtist = normalizeLookupText(track.artistName);

  for (const localTr of localAudioTracks) {
    const extLocalId = (localTr as Track & { localTrackId?: string }).localTrackId;
    if (snapLocalId && (localTr.id === snapLocalId || extLocalId === snapLocalId)) {
      return localTr;
    }
    if (snapSha && localTr.sha256 && localTr.sha256 === snapSha) {
      return localTr;
    }
    if (
      targetTitle &&
      normalizeLookupText(localTr.title) === targetTitle &&
      (!targetArtist || normalizeLookupText(localTr.artistName) === targetArtist)
    ) {
      return localTr;
    }
  }

  return undefined;
}

/**
 * Determines whether a track has an authorized audio stream safe for muxing
 * into an exported video file.
 *
 * Strictly permits user-owned / VYBE-hosted local audio assets (`/api/local-tracks/:id/stream`,
 * `blob:`, or `data:audio/`). Never captures or extracts Spotify SDK/Connect, YouTube,
 * Apple Music, or DRM-restricted streams.
 */
export function resolveVideoExportAudioEligibility(
  track: ShowcaseTrackItem | null,
  localAudioTracks: Track[] = [],
  getTrackById?: (id: string) => Track | undefined
): VideoAudioEligibility {
  if (!track) {
    return {
      eligible: false,
      audioUrl: null,
      sourceKind: 'none',
      reasonCode: 'no-audio-source',
      resolvedTrackId: null,
      highlightStartSec: null,
      durationSec: 0,
    };
  }

  const snap = (track.trackSnapshot || {}) as Record<string, unknown>;
  const snapAudioUrl = typeof snap.audioUrl === 'string' ? snap.audioUrl : null;
  const snapSourceType = typeof snap.sourceType === 'string' ? snap.sourceType : '';
  const snapHighlight =
    typeof snap.highlightStartSec === 'number' && Number.isFinite(snap.highlightStartSec)
      ? snap.highlightStartSec
      : null;

  const storeTrack = resolveTrackStoreMatch(track, localAudioTracks, getTrackById);

  // Check store local track URL first (fresh auth stream token) then snapshot URL
  const ownedUrl = isOwnedLocalAudioUrl(storeTrack?.audioUrl)
    ? storeTrack.audioUrl
    : isOwnedLocalAudioUrl(snapAudioUrl)
      ? snapAudioUrl
      : null;

  const isLocalSource =
    storeTrack?.sourceType === 'local' ||
    snapSourceType === 'local' ||
    track.canonicalTrackKey.startsWith('local-tr-');

  if (ownedUrl && isLocalSource) {
    return {
      eligible: true,
      audioUrl: ownedUrl,
      sourceKind: 'local-owned',
      reasonCode: 'local-owned',
      resolvedTrackId: storeTrack?.id ?? (typeof snap.localTrackId === 'string' ? snap.localTrackId : null),
      highlightStartSec: storeTrack?.highlightStartSec ?? snapHighlight ?? null,
      durationSec: Math.max(track.durationSec || 0, Math.round(storeTrack?.duration || 0)),
    };
  }

  const isSpotifySource =
    storeTrack?.sourceType === 'spotify' ||
    snapSourceType === 'spotify' ||
    typeof snap.spotifyId === 'string' ||
    track.canonicalTrackKey.startsWith('sp-tr-');

  if (isSpotifySource) {
    return {
      eligible: false,
      audioUrl: null,
      sourceKind: 'spotify-restricted',
      reasonCode: 'spotify-stream-restricted',
      resolvedTrackId: storeTrack?.id ?? null,
      highlightStartSec: storeTrack?.highlightStartSec ?? snapHighlight ?? null,
      durationSec: track.durationSec || Math.round(storeTrack?.duration || 0),
    };
  }

  const hasRemoteExternalAudio =
    Boolean(storeTrack?.audioUrl) ||
    Boolean(snapAudioUrl) ||
    Boolean(storeTrack?.youtubeVideoId) ||
    typeof snap.youtubeVideoId === 'string';

  if (hasRemoteExternalAudio) {
    return {
      eligible: false,
      audioUrl: null,
      sourceKind: 'external-restricted',
      reasonCode: 'external-stream-restricted',
      resolvedTrackId: storeTrack?.id ?? null,
      highlightStartSec: storeTrack?.highlightStartSec ?? snapHighlight ?? null,
      durationSec: track.durationSec || Math.round(storeTrack?.duration || 0),
    };
  }

  return {
    eligible: false,
    audioUrl: null,
    sourceKind: 'none',
    reasonCode: 'no-audio-source',
    resolvedTrackId: null,
    highlightStartSec: null,
    durationSec: track.durationSec || 0,
  };
}

export function findEligibleAlbumTracksForVideo(
  tracks: ShowcaseTrackItem[],
  localAudioTracks: Track[],
  getTrackById?: (id: string) => Track | undefined
): Array<{ track: ShowcaseTrackItem; eligibility: VideoAudioEligibility }> {
  const results: Array<{ track: ShowcaseTrackItem; eligibility: VideoAudioEligibility }> = [];
  for (const tr of tracks) {
    const eligibility = resolveVideoExportAudioEligibility(
      tr,
      localAudioTracks,
      getTrackById
    );
    if (eligibility.eligible) {
      results.push({ track: tr, eligibility });
    }
  }
  return results;
}

/**
 * Selects a natural 15-second excerpt start position & effective duration from
 * decoded audio buffer length, honoring an explicit highlight timestamp if present
 * or selecting an engaging mid-intro point without exceeding track bounds.
 */
export function computeAudioExcerptWindow(
  bufferDurationSec: number,
  highlightStartSec: number | null | undefined,
  targetWindowSec = 15
): { startSec: number; playDurationSec: number; fadeInSec: number; fadeOutSec: number } {
  const safeDur = Number.isFinite(bufferDurationSec) ? Math.max(0, bufferDurationSec) : 0;
  if (safeDur <= 0.05) {
    return { startSec: 0, playDurationSec: 0, fadeInSec: 0, fadeOutSec: 0 };
  }

  const maxPlay = Math.min(targetWindowSec, safeDur);
  let startSec = 0;

  if (
    typeof highlightStartSec === 'number' &&
    Number.isFinite(highlightStartSec) &&
    highlightStartSec > 0
  ) {
    startSec = Math.max(0, Math.min(highlightStartSec, Math.max(0, safeDur - maxPlay)));
  } else if (safeDur > targetWindowSec + 20) {
    // Enter around ~25% of track for natural hook/chorus energy while keeping full 15s room
    startSec = Math.min(safeDur * 0.25, Math.max(0, safeDur - targetWindowSec));
  }

  const playDurationSec = Math.min(targetWindowSec, Math.max(0.2, safeDur - startSec));
  const fadeInSec = Math.min(0.45, playDurationSec * 0.15);
  const fadeOutSec = Math.min(1.3, playDurationSec * 0.25);

  return {
    startSec: Math.round(startSec * 100) / 100,
    playDurationSec: Math.round(playDurationSec * 100) / 100,
    fadeInSec,
    fadeOutSec,
  };
}

/**
 * Computes conservative peak normalization gain (never clipping > 0.86 peak)
 * from a decoded AudioBuffer over the chosen excerpt window.
 */
export function computeSafeNormalizationGain(
  buffer: AudioBuffer,
  startSec: number,
  playDurationSec: number,
  targetPeak = 0.82
): number {
  const sampleRate = buffer.sampleRate || 44100;
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(
    buffer.length,
    Math.ceil((startSec + playDurationSec) * sampleRate)
  );
  if (endSample <= startSample) return 0.78;

  let maxAbs = 0;
  const step = Math.max(1, Math.floor((endSample - startSample) / 16000));
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = startSample; i < endSample; i += step) {
      const abs = Math.abs(data[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
  }

  if (maxAbs <= 0.001) return 0.8;
  const rawGain = targetPeak / maxAbs;
  return Math.max(0.35, Math.min(1.18, rawGain));
}

/**
 * Evaluates the cohesive 4-stage, 15.0-second cinematic showcase timeline:
 *   Stage 1 (0.0s – 2.0s): Intro — blurred album art + radial atmosphere fade-in, subtle zoom, header reveal.
 *   Stage 2 (2.0s – 5.0s): Rating Reveal — score counter 0.00 -> final average, floored scale marker glide, full tracklist together.
 *   Stage 3 (5.0s – 12.5s): Presentation — crisp full album rating + legible tracklist, gentle ambient motion, audible speaker waves.
 *   Stage 4 (12.5s – 15.0s): Final Settle — subtle score emphasis, VYBE watermark polish, settled composition.
 */
export function evaluateCinematicVideoTimeline(
  rawElapsedMs: number,
  album: Pick<ComputedAlbumRanking, 'averageScore' | 'formattedAverage'> | null,
  options: {
    durationMs?: number;
    hasAudibleAudio?: boolean;
    reducedMotion?: boolean;
  } = {}
): VideoExportTimelineState {
  const durationMs = options.durationMs ?? VIDEO_EXPORT_DURATION_MS;
  const hasAudibleAudio = Boolean(options.hasAudibleAudio);
  const reducedMotion = Boolean(options.reducedMotion);

  const elapsedMs = reducedMotion
    ? Math.min(durationMs, Math.max(0, rawElapsedMs))
    : Math.max(0, Math.min(durationMs, rawElapsedMs));
  const progress = durationMs > 0 ? elapsedMs / durationMs : 1;

  let stage: VideoExportStageId = 'intro';
  if (elapsedMs >= 12_500) stage = 'settle';
  else if (elapsedMs >= 5_000) stage = 'presentation';
  else if (elapsedMs >= 2_000) stage = 'reveal';

  if (reducedMotion) {
    return {
      elapsedMs,
      durationMs,
      progress,
      stage,
      backdropAlpha: 1,
      backdropZoom: 1,
      headerAlpha: 1,
      headerTranslateY: 0,
      scoreProgress: 1,
      counterText:
        album?.averageScore !== null && album?.averageScore !== undefined
          ? album.formattedAverage ?? album.averageScore.toFixed(2)
          : '—',
      animatedScore: album?.averageScore ?? null,
      categoryAlpha: 1,
      compositionAlpha: 1,
      tracklistAlpha: 1,
      highlightsAlpha: 1,
      ambientGlowPulse: 0.5,
      settleEmphasis: 1,
      brandingAlpha: 1,
      speakerWavesActive: hasAudibleAudio,
      speakerPhase: 0,
    };
  }

  // Stage 1: Album Intro (0 - 2000ms)
  const backdropAlpha = easeOutCubic(Math.min(1, elapsedMs / 750));
  const backdropZoom = 1.11 - easeOutCubic(progress) * 0.11; // 1.11 -> 1.00 smoothly over 15s
  const headerAlpha = easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 220) / 1150)));
  const headerTranslateY = (1 - headerAlpha) * 26;
  const compositionAlpha = easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 140) / 950)));

  // Stage 2: Rating Reveal (2000ms - 5000ms)
  const scoreRaw = Math.max(0, Math.min(1, (elapsedMs - 2000) / 2600));
  const scoreProgress = easeOutQuart(scoreRaw);
  const targetScore = album?.averageScore ?? null;
  const currentScore =
    targetScore === null
      ? null
      : scoreProgress >= 0.999
        ? targetScore
        : Math.max(0, targetScore * scoreProgress);
  const counterText =
    targetScore === null
      ? '—'
      : scoreProgress >= 0.999
        ? album?.formattedAverage ?? targetScore.toFixed(2)
        : (currentScore ?? 0).toFixed(2);

  const categoryAlpha = easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 4100) / 650)));
  const tracklistAlpha = easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 2450) / 1450)));
  const highlightsAlpha = easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 3400) / 1200)));

  // Stage 3 & 4: Gentle ambient breathing & cinematic final settle
  const ambientGlowPulse =
    elapsedMs < 5000
      ? 0.4 * backdropAlpha
      : 0.55 + 0.45 * Math.sin(((elapsedMs - 5000) / 2800) * Math.PI * 2);

  const settleEmphasis =
    elapsedMs < 12_500
      ? 0
      : easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 12_500) / 1800)));

  const brandingAlpha =
    0.72 + 0.28 * easeOutCubic(Math.max(0, Math.min(1, (elapsedMs - 12_000) / 1500)));

  return {
    elapsedMs,
    durationMs,
    progress,
    stage,
    backdropAlpha,
    backdropZoom,
    headerAlpha,
    headerTranslateY,
    scoreProgress,
    counterText,
    animatedScore: currentScore,
    categoryAlpha,
    compositionAlpha,
    tracklistAlpha,
    highlightsAlpha,
    ambientGlowPulse,
    settleEmphasis,
    brandingAlpha,
    speakerWavesActive: hasAudibleAudio,
    speakerPhase: (elapsedMs / 1000) * Math.PI * 3.2,
  };
}

/**
 * Draws an unobtrusive, translucent animated speaker indicator inside Canvas frames
 * or live preview:
 *   - Displays a crisp speaker glyph + 2–3 animated frequency bars in accent palette
 *     ONLY when `audible === true`.
 *   - Displays an honest muted speaker glyph (with diagonal slash & flat bars) when silent.
 */
export function drawCanvasSpeakerIndicator(
  ctx: CanvasRenderingContext2D,
  options: {
    x: number; // right edge when align === 'right', left edge when align === 'left'
    y: number;
    align?: 'left' | 'right';
    audible: boolean;
    phaseRad: number;
    accentHex: string;
    trackLabel?: string | null;
    alpha?: number;
  }
): void {
  const {
    x,
    y,
    align = 'right',
    audible,
    phaseRad,
    accentHex,
    trackLabel,
    alpha = 1,
  } = options;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  const pillH = 28;
  const maxLabelW = trackLabel ? 148 : 0;
  let measuredLabel = '';
  if (trackLabel) {
    ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
    measuredLabel = trackLabel;
    while (
      measuredLabel.length > 3 &&
      ctx.measureText(measuredLabel).width > maxLabelW
    ) {
      measuredLabel = `${measuredLabel.slice(0, -2)}…`;
    }
  }
  const labelW = measuredLabel ? ctx.measureText(measuredLabel).width : 0;
  const barsAreaW = audible ? 20 : 12;
  const pillW = Math.round(14 + 16 + barsAreaW + (labelW > 0 ? labelW + 10 : 6));
  const bx = align === 'right' ? x - pillW : x;

  // Translucent capsule matching album theme
  ctx.fillStyle = 'rgba(10, 12, 20, 0.44)';
  const r = pillH / 2;
  ctx.beginPath();
  ctx.moveTo(bx + r, y);
  ctx.arcTo(bx + pillW, y, bx + pillW, y + pillH, r);
  ctx.arcTo(bx + pillW, y + pillH, bx, y + pillH, r);
  ctx.arcTo(bx, y + pillH, bx, y, r);
  ctx.arcTo(bx, y, bx + pillW, y, r);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = audible ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Speaker cone icon
  const iconX = bx + 11;
  const iconCy = y + pillH / 2;
  ctx.fillStyle = audible ? '#FFFFFF' : 'rgba(255, 255, 255, 0.56)';
  ctx.beginPath();
  ctx.moveTo(iconX, iconCy - 3);
  ctx.lineTo(iconX + 3.5, iconCy - 3);
  ctx.lineTo(iconX + 7.5, iconCy - 6);
  ctx.lineTo(iconX + 7.5, iconCy + 6);
  ctx.lineTo(iconX + 3.5, iconCy + 3);
  ctx.lineTo(iconX, iconCy + 3);
  ctx.closePath();
  ctx.fill();

  if (audible) {
    // 3 vertical acoustic wave bars driven by deterministic phaseRad
    const barBaseX = iconX + 12;
    const offsets = [0, 1.35, 2.5];
    for (let i = 0; i < 3; i += 1) {
      const wave = 0.35 + 0.65 * Math.abs(Math.sin(phaseRad + offsets[i]));
      const barH = 4 + wave * 9;
      ctx.fillStyle = i === 1 ? '#FFFFFF' : accentHex;
      ctx.beginPath();
      ctx.roundRect(barBaseX + i * 5, iconCy - barH / 2, 2.5, barH, 1.25);
      ctx.fill();
    }
  } else {
    // Honest muted slash across speaker
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(iconX + 10, iconCy - 4);
    ctx.lineTo(iconX + 16, iconCy + 4);
    ctx.moveTo(iconX + 16, iconCy - 4);
    ctx.lineTo(iconX + 10, iconCy + 4);
    ctx.stroke();
  }

  if (measuredLabel) {
    ctx.fillStyle = audible ? 'rgba(255, 255, 255, 0.90)' : 'rgba(255, 255, 255, 0.55)';
    ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(measuredLabel, iconX + 16 + barsAreaW, iconCy + 0.5);
  }

  ctx.restore();
}

export function summarizeFrameTimingIntervals(intervalsMs: number[]): {
  avgFrameIntervalMs: number;
  p95FrameIntervalMs: number;
  maxFrameIntervalMs: number;
} {
  if (intervalsMs.length === 0) {
    return {
      avgFrameIntervalMs: 33.33,
      p95FrameIntervalMs: 33.33,
      maxFrameIntervalMs: 33.33,
    };
  }
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p95Idx = Math.min(
    sorted.length - 1,
    Math.floor(sorted.length * 0.95)
  );
  return {
    avgFrameIntervalMs: Math.round((sum / sorted.length) * 100) / 100,
    p95FrameIntervalMs: Math.round(sorted[p95Idx] * 100) / 100,
    maxFrameIntervalMs: Math.round(sorted[sorted.length - 1] * 100) / 100,
  };
}

export function getVideoAccentHexForScore(score: number | null | undefined, fallbackHex: string): string {
  if (typeof score === 'number' && Number.isFinite(score)) {
    return getRatingColorSpec(score).hex;
  }
  return fallbackHex;
}
