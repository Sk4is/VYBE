export type VyboSoundCue =
  | 'open'
  | 'listening_start'
  | 'listening_stop'
  | 'processing'
  | 'worried'
  | 'confused'
  | 'success';

interface VyboSfxOptions {
  enabled?: boolean;
  volume?: number; // 0..1, defaults restrained at 0.45
}

let sfxCtx: AudioContext | null = null;
let activeMasterGain: GainNode | null = null;
const lastPlayedByCue = new Map<VyboSoundCue, number>();

const CUE_COOLDOWN_MS: Record<VyboSoundCue, number> = {
  open: 280,
  listening_start: 260,
  listening_stop: 240,
  processing: 320,
  worried: 360,
  confused: 360,
  success: 360,
};

function getSfxContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sfxCtx || sfxCtx.state === 'closed') {
    try {
      sfxCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sfxCtx;
}

function scheduleTone(
  ctx: AudioContext,
  master: GainNode,
  opts: {
    startOffsetSec: number;
    durationSec: number;
    freqStart: number;
    freqEnd: number;
    type?: OscillatorType;
    peakGain?: number;
  }
) {
  const now = ctx.currentTime + opts.startOffsetSec;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const peak = Math.max(0.01, Math.min(1, opts.peakGain ?? 0.6));

  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(opts.freqStart, now);
  if (Math.abs(opts.freqEnd - opts.freqStart) > 0.5) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      now + opts.durationSec
    );
  }

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + Math.min(0.018, opts.durationSec * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0001, now + opts.durationSec);

  osc.connect(env);
  env.connect(master);

  osc.start(now);
  osc.stop(now + opts.durationSec + 0.02);
  osc.onended = () => {
    try {
      osc.disconnect();
      env.disconnect();
    } catch {
      // ignore
    }
  };
}

export function playVyboCue(
  cue: VyboSoundCue,
  options: VyboSfxOptions = {}
): void {
  if (options.enabled === false) return;
  const userVol =
    typeof options.volume === 'number' && Number.isFinite(options.volume)
      ? Math.max(0, Math.min(1, options.volume))
      : 0.45;
  if (userVol <= 0.01) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prevMs = lastPlayedByCue.get(cue) ?? 0;
  if (nowMs - prevMs < CUE_COOLDOWN_MS[cue]) {
    return;
  }
  lastPlayedByCue.set(cue, nowMs);

  const ctx = getSfxContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      // Fade any previous micro-cue smoothly so sounds never pile up
      if (activeMasterGain) {
        try {
          activeMasterGain.gain.cancelScheduledValues(ctx.currentTime);
          activeMasterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.015);
        } catch {
          // ignore
        }
      }

      const master = ctx.createGain();
      // Keep overall SFX restrained and independent from music volume
      const restrainedScale = userVol * 0.16;
      master.gain.setValueAtTime(restrainedScale, ctx.currentTime);
      master.connect(ctx.destination);
      activeMasterGain = master;

      switch (cue) {
        case 'open':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.085,
            freqStart: 420,
            freqEnd: 630,
            type: 'sine',
            peakGain: 0.55,
          });
          scheduleTone(ctx, master, {
            startOffsetSec: 0.055,
            durationSec: 0.095,
            freqStart: 630,
            freqEnd: 790,
            type: 'triangle',
            peakGain: 0.32,
          });
          break;

        case 'listening_start':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.08,
            freqStart: 587,
            freqEnd: 880,
            type: 'sine',
            peakGain: 0.65,
          });
          break;

        case 'listening_stop':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.075,
            freqStart: 660,
            freqEnd: 466,
            type: 'sine',
            peakGain: 0.48,
          });
          break;

        case 'processing':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.055,
            freqStart: 510,
            freqEnd: 540,
            type: 'sine',
            peakGain: 0.34,
          });
          break;

        case 'worried':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.11,
            freqStart: 415,
            freqEnd: 349,
            type: 'triangle',
            peakGain: 0.52,
          });
          scheduleTone(ctx, master, {
            startOffsetSec: 0.09,
            durationSec: 0.14,
            freqStart: 349,
            freqEnd: 277,
            type: 'sine',
            peakGain: 0.45,
          });
          break;

        case 'confused':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.065,
            freqStart: 440,
            freqEnd: 493,
            type: 'sine',
            peakGain: 0.52,
          });
          scheduleTone(ctx, master, {
            startOffsetSec: 0.085,
            durationSec: 0.09,
            freqStart: 523,
            freqEnd: 659,
            type: 'sine',
            peakGain: 0.55,
          });
          break;

        case 'success':
          scheduleTone(ctx, master, {
            startOffsetSec: 0,
            durationSec: 0.08,
            freqStart: 523.25,
            freqEnd: 523.25,
            type: 'sine',
            peakGain: 0.55,
          });
          scheduleTone(ctx, master, {
            startOffsetSec: 0.06,
            durationSec: 0.09,
            freqStart: 659.25,
            freqEnd: 659.25,
            type: 'sine',
            peakGain: 0.52,
          });
          scheduleTone(ctx, master, {
            startOffsetSec: 0.12,
            durationSec: 0.15,
            freqStart: 783.99,
            freqEnd: 783.99,
            type: 'triangle',
            peakGain: 0.42,
          });
          break;
      }
    } catch {
      // Ignore Web Audio scheduling errors safely
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') trigger();
      })
      .catch(() => {
        // Autoplay restriction before user gesture; fail silently
      });
    return;
  }

  trigger();
}

export function cleanupVyboSoundEngine(): void {
  if (sfxCtx && sfxCtx.state !== 'closed') {
    void sfxCtx.close().catch(() => {});
  }
  sfxCtx = null;
  activeMasterGain = null;
}
