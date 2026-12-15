let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export type ShowcaseCueType = 'intro' | 'reveal' | 'unrated' | 'finale';

export function playShowcaseCue(
  cue: ShowcaseCueType,
  enabled: boolean,
  scoreRatio = 0.7
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.connect(ctx.destination);

    if (cue === 'intro') {
      const freqs = [220, 329.63, 440];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.06);
        g.gain.setValueAtTime(0.0001, now + idx * 0.06);
        g.gain.linearRampToValueAtTime(0.025, now + idx * 0.06 + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.9);
        osc.connect(g);
        g.connect(master);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.95);
      });
      return;
    }

    if (cue === 'reveal') {
      const clamped = Math.max(0, Math.min(1, scoreRatio));
      // Delicate pentatonic harmonic pitch scaled subtly by rating score
      const baseFreq = 392 + clamped * 260;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.38);
      return;
    }

    if (cue === 'unrated') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.014, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.16);
      return;
    }

    if (cue === 'finale') {
      const freqs = [261.63, 392.0, 523.25, 659.25];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const start = now + idx * 0.07;
        osc.frequency.setValueAtTime(f, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.026, start + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(start + 1.3);
      });
    }
  } catch {
    // Audio playback failed or blocked; remain silent without interrupting presentation
  }
}
