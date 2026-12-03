import { Move, RotateCcw, Upload } from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import {
  CLOCK_FONT_STYLES,
  CLOCK_SIZE_PRESET_PX,
  LAYOUT_PRESETS,
} from '../../data/layoutPresets';
import { getRegisteredProviders } from '../../services/musicProvider';
import {
  BackgroundMode,
  ClockColorSource,
  ClockFormat,
  ClockSizePreset,
  LyricIntensityLevel,
  LyricSizeLevel,
  LyricStylePreset,
  MusicSourceFilter,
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
    setLayoutPreset,
    setIsEditingLayout,
    resetCurrentLayout,
    resetAllLayouts,
    activeClockConfig,
    updateClockConfig,
    resetClockForPreset,
    navigateTo,
    setVolume,
    audioAnalyserAvailable,
    youtubeConfigured,
    currentTrack,
    isPlaying,
    playLocalMediaFile,
  } = useVybe();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const providers = getRegisteredProviders(youtubeConfigured);

  const visualModes: { id: VisualMode; title: string; desc: string }[] = [
    {
      id: 'normal',
      title: 'Normal Player',
      desc: 'Main stage with album carousel (Ambient Canvas), fullscreen local video, or official YouTube stage.',
    },
    {
      id: 'canvas-lyrics',
      title: 'Canvas + Lyrics',
      desc: 'Dynamic stage paired with customizable centered synchronized lyrics.',
    },
    {
      id: 'lyrics-only',
      title: 'Lyrics Only',
      desc: 'Artwork or video on the left with smooth scrolling lyrics on the right.',
    },
  ];

  const backgroundModes: {
    id: BackgroundMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'visualizer',
      title: 'Ambient Canvas (Default)',
      desc: 'Fluid animated WebGL gradients driven by true song colors, 3D album carousel, and compact YouTube dock.',
    },
    {
      id: 'video',
      title: 'Video Background / Stage',
      desc: 'Edge-to-edge fullscreen <video> background behind all UI for local HTML5 video files, or a compliant unobstructed YouTube stage.',
    },
  ];

  const lyricStyles: {
    id: LyricStylePreset;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'cinematic-3d',
      title: 'Cinematic 3D (Default)',
      desc: 'Bold rounded typography, soft extrusion, layered shadows, and 3D depth tilt.',
    },
    {
      id: 'curved-carousel',
      title: 'Curved 3D Carousel',
      desc: '5–7 lines arcing smoothly along a vertical cylindrical drum with radial tilt and depth blur.',
    },
    {
      id: 'smooth-flow',
      title: 'Smooth Flow',
      desc: 'Softer typography, subtle blur on inactive lines, and calm vertical glide.',
    },
    {
      id: 'karaoke-glow',
      title: 'Karaoke Glow',
      desc: 'Energetic neon glow tinted with song accent colors and crisp active emphasis.',
    },
    {
      id: 'floating-depth',
      title: 'Floating Depth',
      desc: 'Orbital lateral drift and deeper Z-axis spatial rotation across phrases.',
    },
    {
      id: 'minimal',
      title: 'Minimal',
      desc: 'Clean understated typography with smooth fades and zero heavy shadows.',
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
      desc: 'Fade controls after 3 seconds of inactivity; keep background, borders & clock.',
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

  const isRealAnalysis =
    currentTrack.sourceType === 'demo' &&
    audioAnalyserAvailable &&
    isPlaying &&
    settings.borderAudioReactive;

  const previewInactiveAlpha = Math.max(
    0.15,
    Math.min(0.75, settings.lyricsInactiveOpacity / 100)
  );
  const previewBackdropAlpha =
    settings.lyricsBackdropContrast === 'high'
      ? 0.65
      : settings.lyricsBackdropContrast === 'low'
        ? 0.16
        : 0.38;

  const previewFontClass =
    settings.lyricsFontSize === 'small'
      ? 'text-lg sm:text-xl'
      : settings.lyricsFontSize === 'large'
        ? 'text-2xl sm:text-3xl'
        : 'text-xl sm:text-2xl';

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-16 pb-28"
    >
      <div className="max-w-4xl mx-auto vybe-glass-floating rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="border-b border-white/10 pb-5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Preferences
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Customize interface layout presets, drag-and-drop panels, clock typography &amp; effects, background mode, lyrics, and audio sources. Saved locally.
          </p>
        </div>

        {/* Interface Layout Presets & Editor */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Interface Layout
              </h2>
              <p className="text-xs text-zinc-400">
                Choose a modular spatial preset or enter Edit Layout mode to drag, snap, and resize panels per preset.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setVisualMode('normal');
                  setIsEditingLayout(true);
                  navigateTo('home');
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
              >
                <Move className="w-3.5 h-3.5" />
                <span>Edit Layout</span>
              </button>
              <button
                type="button"
                onClick={resetCurrentLayout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Current Layout</span>
              </button>
              {!confirmResetAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors"
                >
                  Reset All Layouts
                </button>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/20 border border-rose-400/35">
                  <span className="text-[11px] text-rose-100">Reset all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllLayouts();
                      setConfirmResetAll(false);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-rose-500/80 text-white text-[11px] font-semibold"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="px-1.5 py-0.5 rounded-lg text-[11px] text-zinc-200"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LAYOUT_PRESETS.map((preset) => {
              const active = settings.layoutPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setLayoutPreset(preset.id)}
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/35 shadow-lg'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">
                      {preset.name}
                    </p>
                    {preset.recommended && (
                      <span className="text-[10px] font-medium text-amber-300">
                        Recommended
                      </span>
                    )}
                    {preset.legacy && (
                      <span className="text-[10px] font-medium text-zinc-400">
                        Classic
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    {preset.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {settings.layoutPreset === 'orbit-player' && (
            <div className="vybe-glass-subtle rounded-2xl p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Orbit circular playback progress ring
                </p>
                <p className="text-xs text-zinc-400">
                  Interactive radial scrubber surrounding the Orbit Player center artwork
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.orbitProgressRing}
                onClick={() =>
                  updateSettings({
                    orbitProgressRing: !settings.orbitProgressRing,
                  })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  settings.orbitProgressRing ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.orbitProgressRing ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}
        </section>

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

        {/* Background Mode */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Background Mode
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
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Video playback architecture: Authorized local HTML5 videos (.mp4, .webm, .mov) render edge-to-edge fullscreen behind Clock, Lyrics, Queue &amp; Web Audio reactive borders. Official YouTube IFrame playback remains uncropped and unobstructed in compliance with YouTube Terms without covering native controls, branding, or ads.
          </p>
        </section>

        {/* Lyrics Appearance */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Lyrics Appearance
            </h2>
            <span className="text-[11px] text-zinc-400">
              Updates all lyric views immediately without interrupting playback
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {lyricStyles.map((preset) => {
              const active = settings.lyricsStyle === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateSettings({ lyricsStyle: preset.id })}
                  className={`p-3.5 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <p className="text-xs font-semibold text-white">
                    {preset.title}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                    {preset.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Live Lyrics Style Preview */}
          <div
            className="rounded-2xl border border-white/10 p-5 text-center space-y-2 overflow-hidden"
            style={{
              background: `radial-gradient(ellipse at center, rgba(4, 6, 12, ${previewBackdropAlpha}) 0%, rgba(12, 14, 22, 0.45) 100%)`,
            }}
          >
            <p className="text-[10px] uppercase tracking-widest text-zinc-400 mb-1">
              Live Style Preview · {lyricStyles.find((s) => s.id === settings.lyricsStyle)?.title}
            </p>
            <p
              className="text-sm font-medium text-zinc-200 transition-all"
              style={{
                opacity: previewInactiveAlpha,
                filter:
                  settings.lyricsStyle === 'smooth-flow'
                    ? 'blur(0.9px)'
                    : settings.lyricsStyle === 'curved-carousel'
                      ? 'blur(0.45px)'
                      : undefined,
                transform:
                  settings.lyricsStyle === 'curved-carousel'
                    ? 'perspective(520px) rotateX(20deg) scale(0.88)'
                    : settings.lyricsStyle === 'floating-depth'
                      ? 'perspective(500px) rotateX(12deg) translateX(-10px) scale(0.88)'
                      : undefined,
              }}
            >
              Drifting slowly through the quiet city glow
            </p>
            <p
              className={`transition-all ${previewFontClass} ${
                settings.lyricsStyle === 'minimal'
                  ? 'font-semibold text-white'
                  : settings.lyricsStyle === 'smooth-flow'
                    ? 'font-display font-semibold text-white'
                    : 'font-display font-extrabold text-white'
              }`}
              style={{
                color:
                  settings.lyricsStyle === 'karaoke-glow'
                    ? 'rgb(var(--vybe-accent))'
                    : undefined,
                textShadow:
                  settings.lyricsStyle === 'minimal'
                    ? 'none'
                    : settings.lyricsStyle === 'karaoke-glow'
                      ? '0 0 20px rgba(var(--vybe-accent), 0.85), 0 0 38px rgba(var(--vybe-glow), 0.7)'
                      : settings.lyricsStyle === 'smooth-flow'
                        ? '0 4px 18px rgba(0,0,0,0.45)'
                        : '0 2px 0 rgba(0,0,0,0.34), 0 6px 0 rgba(0,0,0,0.22), 0 14px 30px rgba(0,0,0,0.6), 0 0 36px rgba(var(--vybe-glow), 0.65)',
              }}
            >
              Every frequency shimmers in neon light
            </p>
            <p
              className="text-sm font-medium text-zinc-200 transition-all"
              style={{
                opacity: previewInactiveAlpha,
                filter:
                  settings.lyricsStyle === 'smooth-flow'
                    ? 'blur(0.9px)'
                    : settings.lyricsStyle === 'curved-carousel'
                      ? 'blur(0.45px)'
                      : undefined,
                transform:
                  settings.lyricsStyle === 'curved-carousel'
                    ? 'perspective(520px) rotateX(-20deg) scale(0.88)'
                    : settings.lyricsStyle === 'floating-depth'
                      ? 'perspective(500px) rotateX(-12deg) translateX(10px) scale(0.88)'
                      : undefined,
              }}
            >
              Waiting for the next chord to arrive
            </p>
          </div>

          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
            {/* Font Size */}
            <div className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Font size</p>
                <p className="text-xs text-zinc-400">
                  Adapts base typography scale while preserving automatic long-phrase wrapping
                </p>
              </div>
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(['small', 'medium', 'large'] as LyricSizeLevel[]).map(
                  (sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateSettings({ lyricsFontSize: sz })}
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                        settings.lyricsFontSize === sz
                          ? 'bg-white/20 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {sz}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Animation Intensity */}
            <div className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Animation intensity
                </p>
                <p className="text-xs text-zinc-400">
                  Controls glide pacing and spring motion between active phrases
                </p>
              </div>
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(['low', 'medium', 'high'] as LyricIntensityLevel[]).map(
                  (lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        updateSettings({ lyricsAnimationIntensity: lvl })
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                        settings.lyricsAnimationIntensity === lvl
                          ? 'bg-white/20 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Background Contrast */}
            <div className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Background contrast
                </p>
                <p className="text-xs text-zinc-400">
                  Soft radial scrim behind lyrics for crisp readability
                </p>
              </div>
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(['low', 'medium', 'high'] as LyricIntensityLevel[]).map(
                  (lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        updateSettings({ lyricsBackdropContrast: lvl })
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                        settings.lyricsBackdropContrast === lvl
                          ? 'bg-white/20 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Inactive Lyric Opacity */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Inactive lyric opacity
                </p>
                <p className="text-xs text-zinc-400">
                  Visibility of previous and upcoming lyric lines
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={15}
                  max={75}
                  value={settings.lyricsInactiveOpacity}
                  onChange={(e) =>
                    updateSettings({
                      lyricsInactiveOpacity: Number(e.target.value),
                    })
                  }
                  aria-label="Inactive lyric opacity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.lyricsInactiveOpacity}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Interface Auto-Hide */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Interface Visibility &amp; Auto-Hide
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

        {/* Advanced Clock Appearance (Persisted per Interface Preset) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Clock Appearance
              </h2>
              <p className="text-xs text-zinc-400">
                Typography, scaling, colors, glass panel &amp; depth effects saved independently for{' '}
                {LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset)?.name}.
              </p>
            </div>
            <button
              type="button"
              onClick={resetClockForPreset}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Clock</span>
            </button>
          </div>

          {/* 6 Typography Styles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {CLOCK_FONT_STYLES.map((styleOpt) => {
              const active = activeClockConfig.fontStyle === styleOpt.id;
              return (
                <button
                  key={styleOpt.id}
                  type="button"
                  onClick={() => updateClockConfig({ fontStyle: styleOpt.id })}
                  className={`p-3 rounded-2xl text-left transition-all border ${
                    active
                      ? 'bg-white/15 border-white/35'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <p className="text-xs font-semibold text-white truncate">
                    {styleOpt.name}
                  </p>
                  <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                    {styleOpt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
            {/* Show / Format / Seconds / Date */}
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">Show clock</p>
                  <p className="text-xs text-zinc-400">Toggle clock visibility</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeClockConfig.visible}
                  onClick={() =>
                    updateClockConfig({ visible: !activeClockConfig.visible })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                    activeClockConfig.visible ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      activeClockConfig.visible ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-white">Time format</span>
                <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {(['12h', '24h'] as ClockFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => updateClockConfig({ format: fmt })}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        activeClockConfig.format === fmt
                          ? 'bg-white/20 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {fmt === '12h' ? '12-Hour' : '24-Hour'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-white">Show seconds</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeClockConfig.showSeconds}
                  onClick={() =>
                    updateClockConfig({
                      showSeconds: !activeClockConfig.showSeconds,
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                    activeClockConfig.showSeconds ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      activeClockConfig.showSeconds
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-white">Show date</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeClockConfig.showDate}
                  onClick={() =>
                    updateClockConfig({ showDate: !activeClockConfig.showDate })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                    activeClockConfig.showDate ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      activeClockConfig.showDate ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Size Presets & Proportions */}
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-white">Size presets</p>
                <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {(['small', 'medium', 'large', 'xlarge'] as ClockSizePreset[]).map(
                    (sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateClockConfig({
                            sizePreset: sz,
                            fontSizePx: CLOCK_SIZE_PRESET_PX[sz],
                          })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                          activeClockConfig.sizePreset === sz
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Font size</span>
                    <span className="font-mono-tabular">{activeClockConfig.fontSizePx}px</span>
                  </div>
                  <input
                    type="range"
                    min={36}
                    max={180}
                    value={activeClockConfig.fontSizePx}
                    onChange={(e) =>
                      updateClockConfig({ fontSizePx: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Letter spacing</span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.letterSpacingEm.toFixed(2)}em
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.04}
                    max={0.24}
                    step={0.01}
                    value={activeClockConfig.letterSpacingEm}
                    onChange={(e) =>
                      updateClockConfig({
                        letterSpacingEm: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Line height</span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.78}
                    max={1.25}
                    step={0.02}
                    value={activeClockConfig.lineHeight}
                    onChange={(e) =>
                      updateClockConfig({ lineHeight: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Horizontal scale</span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.scaleX.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={activeClockConfig.scaleX}
                    onChange={(e) =>
                      updateClockConfig({ scaleX: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Vertical scale</span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.scaleY.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={activeClockConfig.scaleY}
                    onChange={(e) =>
                      updateClockConfig({ scaleY: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Date size</span>
                    <span className="font-mono-tabular">{activeClockConfig.dateSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={20}
                    value={activeClockConfig.dateSize}
                    onChange={(e) =>
                      updateClockConfig({ dateSize: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>
              </div>
            </div>

            {/* Color, Gradient & Effects */}
            <div className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-white mr-1">
                    Color source
                  </span>
                  {(
                    [
                      { id: 'song', label: 'Song Theme' },
                      { id: 'artwork', label: 'Artwork Palette' },
                      { id: 'custom', label: 'Manual Color' },
                    ] as { id: ClockColorSource; label: string }[]
                  ).map((cs) => (
                    <button
                      key={cs.id}
                      type="button"
                      onClick={() => updateClockConfig({ colorSource: cs.id })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        activeClockConfig.colorSource === cs.id
                          ? 'bg-white/20 text-white'
                          : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {cs.label}
                    </button>
                  ))}
                  {activeClockConfig.colorSource === 'custom' && (
                    <input
                      type="color"
                      aria-label="Custom clock hex color"
                      value={activeClockConfig.customColor}
                      onChange={(e) =>
                        updateClockConfig({ customColor: e.target.value })
                      }
                      className="w-8 h-7 rounded cursor-pointer bg-transparent border border-white/20"
                    />
                  )}
                </div>

                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeClockConfig.gradientText}
                      onChange={(e) =>
                        updateClockConfig({ gradientText: e.target.checked })
                      }
                      className="accent-white rounded"
                    />
                    <span>Gradient text</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeClockConfig.glassPanel}
                      onChange={(e) =>
                        updateClockConfig({ glassPanel: e.target.checked })
                      }
                      className="accent-white rounded"
                    />
                    <span>Glass backing panel</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Clock opacity</span>
                    <span className="font-mono-tabular">{activeClockConfig.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={activeClockConfig.opacity}
                    onChange={(e) =>
                      updateClockConfig({ opacity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Soft glow</span>
                    <span className="font-mono-tabular">{activeClockConfig.glowIntensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeClockConfig.glowIntensity}
                    onChange={(e) =>
                      updateClockConfig({ glowIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Shadow depth</span>
                    <span className="font-mono-tabular">{activeClockConfig.shadowDepth}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeClockConfig.shadowDepth}
                    onChange={(e) =>
                      updateClockConfig({ shadowDepth: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>3D extrusion</span>
                    <span className="font-mono-tabular">{activeClockConfig.extrusion}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeClockConfig.extrusion}
                    onChange={(e) =>
                      updateClockConfig({ extrusion: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Mirror reflection</span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.reflectionIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeClockConfig.reflectionIntensity}
                    onChange={(e) =>
                      updateClockConfig({
                        reflectionIntensity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>
                      {activeClockConfig.glassPanel
                        ? 'Glass transparency'
                        : 'Backdrop contrast'}
                    </span>
                    <span className="font-mono-tabular">
                      {activeClockConfig.glassPanel
                        ? activeClockConfig.glassTransparency
                        : activeClockConfig.backdropContrast}
                      %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={
                      activeClockConfig.glassPanel
                        ? activeClockConfig.glassTransparency
                        : activeClockConfig.backdropContrast
                    }
                    onChange={(e) =>
                      updateClockConfig(
                        activeClockConfig.glassPanel
                          ? { glassTransparency: Number(e.target.value) }
                          : { backdropContrast: Number(e.target.value) }
                      )
                    }
                    className="w-full accent-white"
                  />
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* Reactive Screen Borders & Atmosphere */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Audio-Reactive Edge Borders &amp; Motion
          </h2>
          <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Enable edge waveform borders
                </p>
                <p className="text-xs text-zinc-400">
                  Thin luminous neon perimeter lines tinted dynamically by the current song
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
                    Real audio spectrum analysis
                  </p>
                  <span
                    className={`text-[11px] font-mono-tabular font-semibold tracking-wide ${
                      isRealAnalysis ? 'text-emerald-300' : 'text-amber-200'
                    }`}
                  >
                    {isRealAnalysis ? 'REAL AUDIO ANALYSIS' : 'AMBIENT FALLBACK'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {currentTrack.sourceType === 'youtube'
                    ? 'YouTube IFrame does not expose audio spectrum data; edge borders use honest ambient motion synced only to play/pause state.'
                    : isRealAnalysis
                      ? 'Web Audio AnalyserNode active — driving bass displacement, mid/treble ripples, RMS glow, and transient pulses.'
                      : 'Uses Web Audio AnalyserNode for authorized demo, local audio & HTML5 video playback; calm ambient fallback when paused.'}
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
                <p className="text-sm font-medium text-white">Edge intensity</p>
                <p className="text-xs text-zinc-400">
                  Master visibility of the neon perimeter waveform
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
                  aria-label="Edge intensity"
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
                  Real audio sensitivity
                </p>
                <p className="text-xs text-zinc-400">
                  Scales AnalyserNode gain and transient onset responsiveness for accessible audio
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={settings.borderSensitivity}
                  onChange={(e) =>
                    updateSettings({
                      borderSensitivity: Number(e.target.value),
                    })
                  }
                  aria-label="Edge sensitivity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.borderSensitivity}%
                </span>
              </div>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Glow intensity</p>
                <p className="text-xs text-zinc-400">
                  Neon bloom radius and inner halo luminance
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.borderGlowIntensity}
                  onChange={(e) =>
                    updateSettings({
                      borderGlowIntensity: Number(e.target.value),
                    })
                  }
                  aria-label="Glow intensity"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.borderGlowIntensity}%
                </span>
              </div>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Wave amplitude</p>
                <p className="text-xs text-zinc-400">
                  Inward displacement depth of bass and harmonic peaks
                </p>
              </div>
              <div className="flex items-center gap-3 min-w-[200px]">
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={settings.borderWaveAmplitude}
                  onChange={(e) =>
                    updateSettings({
                      borderWaveAmplitude: Number(e.target.value),
                    })
                  }
                  aria-label="Wave amplitude"
                  className="flex-1 accent-white"
                />
                <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                  {settings.borderWaveAmplitude}%
                </span>
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Show audio analysis diagnostic badge
                </p>
                <p className="text-xs text-zinc-400">
                  Optional discreet indicator showing REAL AUDIO ANALYSIS vs AMBIENT FALLBACK
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.showAudioDiagnostic}
                onClick={() =>
                  updateSettings({
                    showAudioDiagnostic: !settings.showAudioDiagnostic,
                  })
                }
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  settings.showAudioDiagnostic ? 'bg-white/80' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                    settings.showAudioDiagnostic
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Ambient canvas intensity
                </p>
                <p className="text-xs text-zinc-400">
                  Adjust parallax motion, brightness, and fluid shader vibrancy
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
                  Minimize drift, spring transitions, and color transition speed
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

        {/* Extensible Music Sources */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Music Sources
              </h2>
              <p className="text-xs text-zinc-400">
                Active search scope and connected streaming or local adapters.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                {(
                  [
                    { id: 'all', label: 'All Sources' },
                    { id: 'youtube', label: 'YouTube' },
                    { id: 'local-demo', label: 'Local & Demo' },
                  ] as { id: MusicSourceFilter; label: string }[]
                ).map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => updateSettings({ activeMusicSource: src.id })}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      settings.activeMusicSource === src.id
                        ? 'bg-white/20 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    playLocalMediaFile(file);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Load Local Audio / Video</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
