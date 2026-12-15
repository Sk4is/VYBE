import { AudioBandLevels, TrackSourceType } from '../types/music';

/**
 * Three-tier provider-aware reactivity model:
 * - 'real-audio': Genuine Web Audio AnalyserNode FFT + RMS telemetry from non-DRM local media.
 * - 'verified-rhythmic': Provider-supplied beat/energy telemetry ONLY when genuinely available & authorized.
 *   (Never synthesized from BPM metadata or deprecated/403 Spotify /audio-analysis or /audio-features.)
 * - 'ambient-fallback': Honest artistic ambient reactivity during DRM/external playback (Spotify SDK,
 *   Spotify Connect, 30s Preview, Podcasts) or idle/paused states without audio telemetry.
 */
export type AudioReactivityMode =
  | 'real-audio'
  | 'verified-rhythmic'
  | 'ambient-fallback';

export interface VerifiedRhythmicData {
  verified: true;
  sourceLabel: string;
  energy: number;
  pulseEnvelope: number;
  beatConfidence: number;
}

export interface AmbientVisualDrive {
  activePlayback: boolean;
  motionLift: number;
  waveUndulation: number;
  depthPulse: number;
  shimmerSweep: number;
  edgeAura: number;
  flowMultiplier: number;
}

export interface VisualShaderTargets {
  mode: AudioReactivityMode;
  targetBass: number;
  targetMid: number;
  targetTreble: number;
  targetEnergy: number;
  targetAmbientWave: number;
  targetAmbientDepth: number;
  targetAmbientEdge: number;
  flowBoost: number;
}

export interface AudioTrackerState {
  peakBass: number;
  peakMid: number;
  peakTreble: number;
  peakRms: number;
  movingEnergy: number;
  transient: number;
  lastTrackId: string;
  lastReadPerfMs: number;
  cachedSampleRate: number;
  cachedBinCount: number;
  spectrumBinRanges: Array<[number, number]>;
  spectrum: number[];
}

export function createAudioTrackerState(): AudioTrackerState {
  return {
    peakBass: 0.18,
    peakMid: 0.15,
    peakTreble: 0.12,
    peakRms: 0.14,
    movingEnergy: 0.08,
    transient: 0,
    lastTrackId: '',
    lastReadPerfMs: 0,
    cachedSampleRate: 0,
    cachedBinCount: 0,
    spectrumBinRanges: [],
    spectrum: new Array(24).fill(0) as number[],
  };
}

/**
 * Cleanly resets running AGC peaks, moving energy, transients, and 24-band spectrum
 * when switching tracks or switching between audio sources (e.g. Local MP3 <-> Spotify).
 */
export function resetAudioTrackerState(
  tracker: AudioTrackerState,
  nextTrackId = ''
): void {
  tracker.peakBass = 0.2;
  tracker.peakMid = 0.16;
  tracker.peakTreble = 0.13;
  tracker.peakRms = 0.16;
  tracker.movingEnergy = 0.08;
  tracker.transient = 0;
  tracker.lastTrackId = nextTrackId;
  tracker.lastReadPerfMs = 0;
  tracker.spectrum.fill(0);
}

export function resolveAudioReactivityMode(params: {
  sourceType?: TrackSourceType | null;
  bands: Pick<AudioBandLevels, 'live'>;
  verifiedRhythmic?: VerifiedRhythmicData | null;
}): AudioReactivityMode {
  if (params.sourceType === 'local' && params.bands.live) {
    return 'real-audio';
  }
  if (
    params.verifiedRhythmic &&
    params.verifiedRhythmic.verified &&
    params.verifiedRhythmic.beatConfidence > 0
  ) {
    return 'verified-rhythmic';
  }
  return 'ambient-fallback';
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

/**
 * Computes smooth, non-periodic aesthetic ambient modulation for DRM/external playback
 * (Spotify SDK, Connect, 30s Preview, Podcasts) without fabricating fake bass telemetry.
 */
export function computeAmbientVisualDrive(params: {
  posSec: number;
  seedNorm: number;
  isPlaying: boolean;
  motionEnabled: boolean;
  isLyricsOnly?: boolean;
}): AmbientVisualDrive {
  const { posSec, seedNorm, isPlaying, motionEnabled, isLyricsOnly = false } = params;
  if (!motionEnabled || !isPlaying) {
    return {
      activePlayback: false,
      motionLift: 0,
      waveUndulation: 0,
      depthPulse: 0,
      shimmerSweep: 0,
      edgeAura: 0,
      flowMultiplier: 1,
    };
  }

  const safePos = Number.isFinite(posSec) ? Math.max(0, posSec) : 0;
  const phase = (Number.isFinite(seedNorm) ? seedNorm : 0) * Math.PI * 2;
  const calmFactor = isLyricsOnly ? 0.72 : 1;

  // Multi-harmonic incommensurate waves create an organic musical swell without repetitive loops
  const swellA = 0.5 + 0.5 * Math.sin(safePos * 0.78 + phase);
  const swellB = 0.5 + 0.5 * Math.cos(safePos * 0.43 - phase * 0.65);
  const rippleC = 0.5 + 0.5 * Math.sin(safePos * 1.37 + phase * 1.4);
  const driftD = 0.5 + 0.5 * Math.cos(safePos * 0.27 + phase * 0.35);

  const waveUndulation = clamp01((swellA * 0.54 + rippleC * 0.32 + driftD * 0.14) * calmFactor);
  const depthPulse = clamp01((swellB * 0.58 + swellA * 0.27 + driftD * 0.15) * calmFactor);
  const shimmerSweep = clamp01((rippleC * 0.46 + swellB * 0.34 + swellA * 0.20) * calmFactor);
  const edgeAura = clamp01((0.36 + swellA * 0.36 + swellB * 0.28) * calmFactor);
  const motionLift = clamp01(0.42 + waveUndulation * 0.34 + depthPulse * 0.24);
  const flowMultiplier = 1 + (0.28 + waveUndulation * 0.24) * calmFactor;

  return {
    activePlayback: true,
    motionLift,
    waveUndulation,
    depthPulse,
    shimmerSweep,
    edgeAura,
    flowMultiplier,
  };
}

/**
 * Translates real audio analysis, optional verified rhythmic input, or ambient fallback
 * into continuous shader / 2D canvas target values while keeping bass/mid/treble honest.
 */
export function computeVisualShaderTargets(params: {
  sourceType?: TrackSourceType | null;
  bands: AudioBandLevels;
  verifiedRhythmic?: VerifiedRhythmicData | null;
  posSec: number;
  seedNorm: number;
  isPlaying: boolean;
  motionEnabled: boolean;
  isLyricsOnly?: boolean;
}): VisualShaderTargets {
  const {
    sourceType,
    bands,
    verifiedRhythmic = null,
    posSec,
    seedNorm,
    isPlaying,
    motionEnabled,
    isLyricsOnly = false,
  } = params;

  const mode = resolveAudioReactivityMode({
    sourceType,
    bands,
    verifiedRhythmic,
  });

  if (!motionEnabled) {
    return {
      mode,
      targetBass: 0,
      targetMid: 0,
      targetTreble: 0,
      targetEnergy: 0.08,
      targetAmbientWave: 0,
      targetAmbientDepth: 0,
      targetAmbientEdge: 0,
      flowBoost: 0,
    };
  }

  if (mode === 'real-audio') {
    const targetBass = clamp01(bands.bass * 0.86 + bands.transient * 0.2);
    const targetMid = clamp01(bands.mid);
    const targetTreble = clamp01(bands.treble);
    const targetEnergy =
      0.14 +
      clamp01(bands.overall * 0.56 + bands.bass * 0.28 + bands.mid * 0.16) * 0.78;

    return {
      mode,
      targetBass,
      targetMid,
      targetTreble,
      targetEnergy,
      // Real FFT drives bass/mid/treble directly; keep ambient modifiers subtle
      targetAmbientWave: clamp01(bands.bass * 0.25),
      targetAmbientDepth: clamp01(bands.overall * 0.25),
      targetAmbientEdge: clamp01(bands.treble * 0.35),
      flowBoost: targetEnergy * 0.42 + targetMid * 0.18,
    };
  }

  if (mode === 'verified-rhythmic' && verifiedRhythmic) {
    const env = clamp01(verifiedRhythmic.pulseEnvelope * verifiedRhythmic.beatConfidence);
    const energy = clamp01(verifiedRhythmic.energy);
    return {
      mode,
      targetBass: 0,
      targetMid: 0,
      targetTreble: 0,
      targetEnergy: 0.18 + energy * 0.58,
      targetAmbientWave: clamp01(0.25 + env * 0.68),
      targetAmbientDepth: clamp01(0.2 + energy * 0.65),
      targetAmbientEdge: clamp01(0.2 + env * 0.7),
      flowBoost: energy * 0.48,
    };
  }

  // Mode C: Ambient fallback (Spotify SDK, Connect, 30s Preview, Podcasts, or paused)
  const drive = computeAmbientVisualDrive({
    posSec,
    seedNorm,
    isPlaying,
    motionEnabled,
    isLyricsOnly,
  });

  if (!drive.activePlayback) {
    return {
      mode,
      targetBass: 0,
      targetMid: 0,
      targetTreble: 0,
      targetEnergy: 0.09,
      targetAmbientWave: 0,
      targetAmbientDepth: 0,
      targetAmbientEdge: 0,
      flowBoost: 0.04,
    };
  }

  const targetEnergy =
    0.26 + drive.waveUndulation * 0.18 + drive.depthPulse * 0.12;

  return {
    mode,
    targetBass: 0,
    targetMid: 0,
    targetTreble: 0,
    targetEnergy,
    targetAmbientWave: drive.waveUndulation,
    targetAmbientDepth: drive.depthPulse,
    targetAmbientEdge: drive.edgeAura,
    flowBoost: targetEnergy * 0.44 + drive.waveUndulation * 0.24,
  };
}
