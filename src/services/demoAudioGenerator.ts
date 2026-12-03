import { SynthProfile } from '../types/music';

const blobUrlCache = new Map<string, string>();

/**
 * Generates a real stereo 16-bit PCM WAV Blob URL in memory for a demonstration track.
 * Features quiet ambient passages, dynamic harmonic swells, punchy kick/bass drops,
 * and crisp percussive transients so Web Audio AnalyserNode frequency analysis reacts naturally.
 */
export function getOrCreateDemoAudioUrl(
  trackId: string,
  durationSeconds: number,
  synth: SynthProfile
): string {
  const existing = blobUrlCache.get(trackId);
  if (existing) {
    return existing;
  }

  const sampleRate = 22050;
  const numChannels = 2;
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const dataBytes = totalSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF/WAVE header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, dataBytes, true);

  const beatDuration = 60 / Math.max(48, synth.tempoBpm);
  const chordDuration = beatDuration * 4;
  const progression =
    synth.progression.length > 0 ? synth.progression : [[0, 4, 7, 11]];
  const twoPi = Math.PI * 2;

  const semitoneToHz = (root: number, semi: number) =>
    root * Math.pow(2, semi / 12);

  let writeOffset = 44;
  let noiseState = 1337;
  const nextNoise = () => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;

    // Master fade-in & fade-out envelope (1.6s in, 2.5s out)
    const fadeIn = Math.min(1, t / 1.6);
    const fadeOut = Math.min(1, Math.max(0, (durationSeconds - t) / 2.5));
    const masterEnv = fadeIn * fadeOut;

    // Musical arrangement arc: quiet intro (0-6s) -> build (6-12s) -> energetic drop -> breakdown -> final drop
    const barIndex = Math.floor(t / chordDuration);
    const cycleBar = barIndex % 8;
    const isIntro = t < 5.5;
    const isBreakdown = !isIntro && cycleBar >= 4 && cycleBar < 6;
    const sectionEnergy = isIntro
      ? 0.24
      : isBreakdown
        ? 0.34
        : cycleBar >= 6
          ? 0.96
          : 0.78;

    // Determine active chord
    const chordIdx = barIndex % progression.length;
    const chordTime = t % chordDuration;
    const chordEnv =
      Math.min(1, chordTime / 0.45) *
      Math.min(1, (chordDuration - chordTime) / 0.35 + 0.38);
    const activeChord = progression[chordIdx];

    // Warm pad voices with gentle stereo detune
    let leftPad = 0;
    let rightPad = 0;

    for (let v = 0; v < activeChord.length; v++) {
      const freq = semitoneToHz(synth.rootHz, activeChord[v]);
      const detuneL = 1 - 0.0022 * (v + 1);
      const detuneR = 1 + 0.0022 * (v + 1);

      const fundamentalL = Math.sin(twoPi * freq * detuneL * t);
      const fundamentalR = Math.sin(twoPi * freq * detuneR * t);
      const harmonicL =
        Math.sin(twoPi * freq * 2 * detuneL * t) * 0.22 * synth.warmth;
      const harmonicR =
        Math.sin(twoPi * freq * 2 * detuneR * t) * 0.22 * synth.warmth;

      leftPad += (fundamentalL + harmonicL) / activeChord.length;
      rightPad += (fundamentalR + harmonicR) / activeChord.length;
    }

    // Punchy low-end kick + sub-bass pulse during active/drop sections
    const beatTime = t % beatDuration;
    const beatIndex = Math.floor(t / beatDuration);
    const kickActive = !isIntro && !isBreakdown;
    const kickPitch = 46 + 96 * Math.exp(-beatTime * 28);
    const kickEnv = kickActive ? Math.exp(-beatTime * 11.5) : 0;
    const kick = Math.sin(twoPi * kickPitch * beatTime) * 0.56 * kickEnv;

    const bassFreq = semitoneToHz(synth.rootHz, activeChord[0] - 12);
    const bassBeatEnv =
      Math.exp(-(beatTime / beatDuration) * 2.2) * (0.28 + sectionEnergy * 0.62);
    const subBass =
      Math.sin(twoPi * bassFreq * t) *
      (0.16 + sectionEnergy * 0.28) *
      bassBeatEnv;

    // Crisp offbeat hi-hat / transient tick for treble & transient detection
    const eighthDur = beatDuration / 2;
    const noteIndex = Math.floor(t / eighthDur) % activeChord.length;
    const noteTime = t % eighthDur;
    const isOffbeat = Math.floor(t / eighthDur) % 2 === 1;
    const hatEnv =
      !isIntro && (isOffbeat || !isBreakdown)
        ? Math.exp(-noteTime * (isOffbeat ? 48 : 72)) *
          (isBreakdown ? 0.06 : 0.16)
        : 0;
    const hat = nextNoise() * hatEnv;

    // Snare/clap transient on beats 2 & 4 during drops
    const isBackbeat = beatIndex % 2 === 1;
    const snareEnv =
      kickActive && isBackbeat ? Math.exp(-beatTime * 22) * 0.22 : 0;
    const snare =
      (nextNoise() * 0.7 + Math.sin(twoPi * 210 * beatTime) * 0.3) * snareEnv;

    // Melodic arpeggiated bell overtone
    const noteEnv = Math.exp(-noteTime * 5.8) * Math.min(1, noteTime / 0.012);
    const bellFreq = semitoneToHz(synth.rootHz * 2, activeChord[noteIndex]);
    const bell =
      (Math.sin(twoPi * bellFreq * t) +
        0.32 * Math.sin(twoPi * bellFreq * 3 * t)) *
      (0.11 + sectionEnergy * 0.1) *
      noteEnv;

    const pan = Math.sin(t * 0.35) * 0.28;
    const padMix = (0.22 + sectionEnergy * 0.24) * chordEnv;

    const sampleL =
      (leftPad * padMix + kick + subBass + snare + hat + bell * (0.5 - pan)) *
      masterEnv;
    const sampleR =
      (rightPad * padMix + kick + subBass + snare + hat + bell * (0.5 + pan)) *
      masterEnv;

    // Soft limiter to prevent digital clipping
    const clampedL = Math.max(-0.94, Math.min(0.94, sampleL));
    const clampedR = Math.max(-0.94, Math.min(0.94, sampleR));

    view.setInt16(writeOffset, Math.round(clampedL * 32767), true);
    view.setInt16(writeOffset + 2, Math.round(clampedR * 32767), true);
    writeOffset += 4;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(trackId, url);
  return url;
}

export function revokeDemoAudioCache(): void {
  blobUrlCache.forEach((url) => URL.revokeObjectURL(url));
  blobUrlCache.clear();
}
