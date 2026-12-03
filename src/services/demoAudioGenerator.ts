import { SynthProfile } from '../types/music';

const blobUrlCache = new Map<string, string>();

/**
 * Generates a real stereo 16-bit PCM WAV Blob URL in memory for a demonstration track.
 * Produces warm polyphonic ambient chords, soft bass pulse, and subtle melodic chimes
 * so HTML5 <audio> playback, seeking, volume, and duration operate on genuine audio data.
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
  const progression = synth.progression.length > 0 ? synth.progression : [[0, 4, 7, 11]];
  const twoPi = Math.PI * 2;

  const semitoneToHz = (root: number, semi: number) =>
    root * Math.pow(2, semi / 12);

  let writeOffset = 44;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;

    // Master fade-in & fade-out envelope (2s in, 2.5s out)
    const fadeIn = Math.min(1, t / 2.0);
    const fadeOut = Math.min(1, Math.max(0, (durationSeconds - t) / 2.5));
    const masterEnv = fadeIn * fadeOut;

    // Determine active chord
    const chordIdx = Math.floor(t / chordDuration) % progression.length;
    const chordTime = t % chordDuration;
    const chordEnv =
      Math.min(1, chordTime / 0.65) *
      Math.min(1, (chordDuration - chordTime) / 0.45 + 0.35);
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
      const harmonicL = Math.sin(twoPi * freq * 2 * detuneL * t) * 0.22 * synth.warmth;
      const harmonicR = Math.sin(twoPi * freq * 2 * detuneR * t) * 0.22 * synth.warmth;

      leftPad += (fundamentalL + harmonicL) / activeChord.length;
      rightPad += (fundamentalR + harmonicR) / activeChord.length;
    }

    // Soft sub-bass root pulse on every beat
    const bassFreq = semitoneToHz(synth.rootHz, activeChord[0] - 12);
    const beatPos = (t % beatDuration) / beatDuration;
    const pulseEnv = Math.exp(-beatPos * 2.4) * 0.55 + 0.25;
    const bass = Math.sin(twoPi * bassFreq * t) * 0.34 * pulseEnv;

    // Gentle arpeggiated bell overtone
    const eighthDur = beatDuration / 2;
    const noteIndex = Math.floor(t / eighthDur) % activeChord.length;
    const noteTime = t % eighthDur;
    const noteEnv = Math.exp(-noteTime * 5.2) * Math.min(1, noteTime / 0.015);
    const bellFreq = semitoneToHz(synth.rootHz * 2, activeChord[noteIndex]);
    const bell =
      (Math.sin(twoPi * bellFreq * t) +
        0.3 * Math.sin(twoPi * bellFreq * 3 * t)) *
      0.16 *
      noteEnv;

    const pan = Math.sin(t * 0.35) * 0.28;
    const sampleL =
      (leftPad * 0.42 * chordEnv + bass + bell * (0.5 - pan)) * masterEnv;
    const sampleR =
      (rightPad * 0.42 * chordEnv + bass + bell * (0.5 + pan)) * masterEnv;

    // Soft tanh-like limiter to guarantee zero digital clipping
    const clampedL = Math.max(-0.92, Math.min(0.92, sampleL));
    const clampedR = Math.max(-0.92, Math.min(0.92, sampleR));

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
