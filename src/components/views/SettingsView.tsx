import { motion } from 'motion/react';
import { useVybe } from '../../context/VybeContext';
import { getRegisteredProviders } from '../../services/musicProvider';
import {
  BackgroundMode,
  ClockFormat,
  VisibilityMode,
  VisualMode,
} from '../../types/music';

export function SettingsView() {
  const {
    settings,
    updateSettings,
    setVisualMode,
    setBackgroundMode,
    setVisibilityMode,
    setVolume,
    audioAnalyserAvailable,
    youtubeConfigured,
    currentTrack,
    isPlaying,
  } = useVybe();

  const providers = getRegisteredProviders(youtubeConfigured);

  const visualModes: { id: VisualMode; title: string; desc: string }[] = [
    {
      id: 'normal',
      title: 'Normal Player',
      desc: 'Fullscreen visualizer, artist album carousel, floating queue, and clock.',
    },
    {
      id: 'canvas-lyrics',
      title: 'Canvas + Lyrics',
      desc: 'Fullscreen visualizer paired with bold dimensional 3D centered lyrics.',
    },
    {
      id: 'lyrics-only',
      title: 'Lyrics Only',
      desc: 'Drifting multi-color palette gradient with artwork and scrolling lyrics.',
    },
  ];

  const backgroundModes: {
    id: BackgroundMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'video',
      title: 'VIDEO STAGE (Default)',
      desc: 'Large, unobstructed official YouTube music video as the centerpiece, framed by song-reactive ambient lighting and thin neon edge waves.',
    },
    {
      id: 'visualizer',
      title: 'IMMERSIVE VISUALIZER',
      desc: 'VYBE animated WebGL visualizer with the 3D album carousel centerpiece and compact compliant YouTube dock.',
    },
  ];

  const visibilityModes: {
    id: VisibilityMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'always',
      title: 'Always Visible',
      desc: 'Keep navigation, queue, and playback controls visible at all times.',
    },
    {
      id: 'auto-3s',
      title: 'Hide After 3s',
      desc: 'Fade controls after 3 seconds of inactivity; keep canvas, borders & clock.',
    },
    {
      id: 'auto-5s',
      title: 'Hide After 5s',
      desc: 'Fade controls after 5 seconds of inactivity; restores on mouse move.',
    },
    {
      id: 'manual-immersive',
      title: 'Manual Immersive',
      desc: 'Hide nonessential panels until you choose to reveal them.',
    },
  ];

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-16 pb-28"
    >
      <div className="max-w-4xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="border-b border-white/10 pb-5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Preferences
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Customize visual modes, video stage preference, auto-hide timing, clock display, reactive edge lighting, and audio playback. Saved locally.
          </p>
        </div>

        {/* Visual Mode */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Visual Mode
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {visualModes.map((mode) => {
              const active = settings.visualMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setVisualMode(mode.id)}
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <p className="text-sm font-semibold text-white">{mode.title}</p>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {mode.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Background Experience */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Playback Stage Background
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {backgroundModes.map((mode) => {
              const active = settings.backgroundMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBackgroundMode(mode.id)}
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <p className="text-sm font-semibold text-white">{mode.title}</p>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {mode.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Interface Auto-Hide */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Interface Visibility & Auto-Hide
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {visibilityModes.map((mode) => {
              const active = settings.visibilityMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setVisibilityMode(mode.id)}
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <p className="text-sm font-semibold text-white">{mode.title}</p>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {mode.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top-Center Clock */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Digital Clock
          </h2>
          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Show large clock</p>
                <p className="text-xs text-zinc-400">
                  Remains visible in Normal, Canvas + Lyrics, and Auto-Hide modes
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.showClock}
                onClick={() => updateSettings({ showClock: !settings.showClock })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                  settings.showClock ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.showClock ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Time format</p>
                <p className="text-xs text-zinc-400">
                  Switch between 12-hour and 24-hour display
                </p>
              </div>
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(['12h', '24h'] as ClockFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => updateSettings({ clockFormat: fmt })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      settings.clockFormat === fmt
                        ? 'bg-white/20 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {fmt === '12h' ? '12-Hour' : '24-Hour'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Clock opacity</p>
                <p className="text-xs text-zinc-400">
                  Blend the condensed clock softly into the background canvas
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={settings.clockOpacity}
                  onChange={(e) =>
                    updateSettings({ clockOpacity: Number(e.target.value) })
                  }
                  aria-label="Clock opacity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.clockOpacity}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Reactive Screen Borders & Atmosphere */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Ambient Lighting & Motion
          </h2>
          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Enable reactive edge lighting
                </p>
                <p className="text-xs text-zinc-400">
                  Glowing perimeter borders tinted dynamically by the current song
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.borderEnabled}
                onClick={() =>
                  updateSettings({ borderEnabled: !settings.borderEnabled })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                  settings.borderEnabled ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.borderEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm font-medium text-white">
                    Edge wave reactivity
                  </p>
                  <span className="text-[11px] font-mono-tabular font-semibold tracking-wide text-zinc-200">
                    {currentTrack.sourceType === 'demo' &&
                    audioAnalyserAvailable &&
                    isPlaying &&
                    settings.borderAudioReactive
                      ? 'Diagnostic: REAL AUDIO ANALYSIS'
                      : 'Diagnostic: AMBIENT FALLBACK'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {currentTrack.sourceType === 'youtube'
                    ? 'YouTube IFrame does not expose audio frequency data; edge waves use procedural ambient motion.'
                    : audioAnalyserAvailable && isPlaying
                      ? 'Web Audio AnalyserNode active — reacting to real bass, midrange, and treble.'
                      : 'Uses Web Audio AnalyserNode for authorized local audio; procedural ambient fallback otherwise.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.borderAudioReactive}
                onClick={() =>
                  updateSettings({
                    borderAudioReactive: !settings.borderAudioReactive,
                  })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  settings.borderAudioReactive ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.borderAudioReactive
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Edge glow intensity
                </p>
                <p className="text-xs text-zinc-400">
                  Controls corner bloom strength and perimeter luminance
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.borderIntensity}
                  onChange={(e) =>
                    updateSettings({ borderIntensity: Number(e.target.value) })
                  }
                  aria-label="Reactive border intensity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.borderIntensity}%
                </span>
              </div>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Background canvas intensity
                </p>
                <p className="text-xs text-zinc-400">
                  Adjust parallax motion, brightness, and ambient particle density
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.backgroundIntensity}
                  onChange={(e) =>
                    updateSettings({
                      backgroundIntensity: Number(e.target.value),
                    })
                  }
                  aria-label="Background animation intensity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.backgroundIntensity}%
                </span>
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Reduced motion</p>
                <p className="text-xs text-zinc-400">
                  Minimize drift, spring animation, and color transition speed
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reducedMotion}
                onClick={() =>
                  updateSettings({ reducedMotion: !settings.reducedMotion })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                  settings.reducedMotion ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.reducedMotion ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Master output volume
                </p>
                <p className="text-xs text-zinc-400">
                  Persisted playback gain level
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(settings.volume * 100)}
                  onChange={(e) => setVolume(Number(e.target.value) / 100)}
                  aria-label="Master volume"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {Math.round(settings.volume * 100)}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Audio Sources */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Audio Sources
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {providers.map((provider) => (
              <div
                key={provider.id}
                className="vybe-glass-subtle rounded-2xl p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-white">
                    {provider.name}
                  </p>
                  <span
                    className={`text-[11px] font-medium ${
                      provider.status === 'connected'
                        ? 'text-emerald-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    {provider.status === 'connected'
                      ? 'Active'
                      : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {provider.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </motion.div>
  );
}
