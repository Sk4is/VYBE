import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Eye,
  MonitorSpeaker,
  Move,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import {
  CLOCK_FONT_STYLES,
  CLOCK_SIZE_PRESET_PX,
  LAYOUT_PRESETS,
  PLAYBACK_BAR_PRESETS,
} from '../../data/layoutPresets';
import { getRegisteredProviders } from '../../services/musicProvider';
import { fetchDiagnosticsSnapshot } from '../../services/musicSearchService';
import { clearAllPersistentCache } from '../../services/persistentCache';
import {
  disconnectSpotify,
  refreshSpotifySession,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import {
  BackgroundMode,
  ClockColorSource,
  ClockConfig,
  ClockFormat,
  ClockSizePreset,
  LayoutPresetId,
  LyricIntensityLevel,
  LyricSizeLevel,
  LyricStylePreset,
  MusicSourceFilter,
  PlaybackBarAccentSource,
  PlaybackBarArtworkSize,
  PlaybackBarButtonStyle,
  PlaybackBarConfig,
  PlaybackBarDensity,
  PlaybackBarInfoAlign,
  PlaybackBarProgressStyle,
  PlaybackBarSpacing,
  PlaybackBarTypography,
  VisibilityMode,
  VisualizerConfig,
  VisualizerPerformanceProfile,
  VisualizerPresentation,
  VisualizerReducedMotionMode,
  VybeDiagnosticsSnapshot,
} from '../../types/music';
import { ImmersiveMusicCanvas } from '../ImmersiveMusicCanvas';
import { LargeClock } from '../LargeClock';
import {
  InteractiveLayoutPreviewStage,
  LayoutPresetMiniPreview,
} from '../LayoutPreview';
import { LyricStyleAnimatedPreview } from '../LyricsEngine';
import {
  PlaybackControlsCapsule,
  PlaybackProgressBar,
} from '../PlaybackBar';

type SettingsTabId =
  | 'all'
  | 'layout'
  | 'playback-bar'
  | 'clock'
  | 'lyrics'
  | 'visualizer'
  | 'background'
  | 'interface-audio';

const SETTINGS_TABS: { id: SettingsTabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'layout', label: 'Layout' },
  { id: 'playback-bar', label: 'Playback Bar' },
  { id: 'clock', label: 'Clock' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'visualizer', label: 'Visualizer' },
  { id: 'background', label: 'Background' },
  { id: 'interface-audio', label: 'Interface & Audio' },
];

export function SettingsView() {
  const {
    settings,
    updateSettings,
    setVisualMode,
    setBackgroundMode,
    setVisibilityMode,
    setHomeSurfaceMode,
    setLayoutPreset,
    setPreviewLayoutPreset,
    setIsEditingLayout,
    resetCurrentLayout,
    resetAllLayouts,
    activeClockConfig,
    updateClockConfig,
    resetClockForPreset,
    activePlaybackBarConfig,
    updatePlaybackBarConfig,
    resetPlaybackBarForPreset,
    activeVisualizerConfig,
    updateVisualizerConfig,
    resetVisualizerForPreset,
    navigateTo,
    setVolume,
    audioAnalyserAvailable,
    spotifyStatus,
    spotifySdkReady,
    spotifyCompatibility,
    refreshSpotifyCompatibility,
    spotifyDevices,
    spotifyDevicesLoading,
    selectedConnectDeviceId,
    setSelectedConnectDeviceId,
    refreshSpotifyDevices,
    transferToConnectDevice,
    playOnConnectDevice,
    refreshSpotifyStatus,
    currentTrack,
    isPlaying,
    playLocalMediaFile,
  } = useVybe();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTabId>('all');
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyActionMsg, setSpotifyActionMsg] = useState<string | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagSnapshot, setDiagSnapshot] =
    useState<VybeDiagnosticsSnapshot | null>(null);
  const [cacheClearedNote, setCacheClearedNote] = useState<string | null>(null);

  const [inspectedLayoutPreset, setInspectedLayoutPreset] =
    useState<LayoutPresetId>(() => settings.layoutPreset);

  useEffect(() => {
    setInspectedLayoutPreset(settings.layoutPreset);
  }, [settings.layoutPreset]);

  const showSection = (tab: Exclude<SettingsTabId, 'all'>) =>
    activeTab === 'all' || activeTab === tab;

  const providers = getRegisteredProviders(spotifyStatus, spotifySdkReady);

  const loadDiagnostics = async () => {
    setDiagLoading(true);
    try {
      const snap = await fetchDiagnosticsSnapshot(settings.activeMusicSource);
      setDiagSnapshot(snap);
    } finally {
      setDiagLoading(false);
    }
  };

  useEffect(() => {
    if (diagOpen) {
      void loadDiagnostics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagOpen]);

  const handleSpotifyConnect = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyActionMsg(null);
    try {
      const res = await startSpotifyAuthPopup();
      if (!res.ok) {
        setSpotifyActionMsg(
          res.message || 'Spotify authorization did not complete.'
        );
      } else {
        setSpotifyActionMsg(res.message || 'Spotify account connected.');
      }
      await refreshSpotifyStatus();
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleSpotifyDisconnect = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyActionMsg(null);
    try {
      await disconnectSpotify();
      await refreshSpotifyStatus();
      setSpotifyActionMsg('Spotify disconnected.');
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleSpotifyRefresh = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyActionMsg(null);
    try {
      const ok = await refreshSpotifySession();
      await refreshSpotifyStatus();
      setSpotifyActionMsg(
        ok
          ? 'Spotify session refreshed.'
          : 'Unable to refresh Spotify session; reconnect if expired.'
      );
    } finally {
      setSpotifyBusy(false);
    }
  };

  // Draft state for Clock customization (live preview + Apply/Cancel/Reset)
  const [draftClock, setDraftClock] = useState<ClockConfig>(
    () => activeClockConfig
  );
  const savedClockSnapshotRef = useRef<ClockConfig>(activeClockConfig);
  const lastPresetRef = useRef(settings.layoutPreset);
  const resetRequestedRef = useRef(false);

  useEffect(() => {
    if (
      lastPresetRef.current !== settings.layoutPreset ||
      resetRequestedRef.current
    ) {
      lastPresetRef.current = settings.layoutPreset;
      resetRequestedRef.current = false;
      setDraftClock(activeClockConfig);
      savedClockSnapshotRef.current = activeClockConfig;
    }
  }, [settings.layoutPreset, activeClockConfig]);

  const updateDraftClock = (partial: Partial<ClockConfig>) => {
    setDraftClock((prev) => ({ ...prev, ...partial }));
  };

  const clockHasChanges =
    JSON.stringify(draftClock) !== JSON.stringify(activeClockConfig);

  const handleApplyClock = () => {
    updateClockConfig(draftClock);
    savedClockSnapshotRef.current = draftClock;
  };

  const handleCancelClock = () => {
    setDraftClock(savedClockSnapshotRef.current);
  };

  const handleResetClock = () => {
    resetRequestedRef.current = true;
    resetClockForPreset();
  };

  // Draft state for Playback Bar customization (live preview + Apply/Cancel/Reset)
  const [draftBar, setDraftBar] = useState<PlaybackBarConfig>(
    () => activePlaybackBarConfig
  );
  const savedBarSnapshotRef = useRef<PlaybackBarConfig>(activePlaybackBarConfig);
  const lastBarPresetRef = useRef(settings.layoutPreset);
  const barResetRequestedRef = useRef(false);

  useEffect(() => {
    if (
      lastBarPresetRef.current !== settings.layoutPreset ||
      barResetRequestedRef.current
    ) {
      lastBarPresetRef.current = settings.layoutPreset;
      barResetRequestedRef.current = false;
      setDraftBar(activePlaybackBarConfig);
      savedBarSnapshotRef.current = activePlaybackBarConfig;
    }
  }, [settings.layoutPreset, activePlaybackBarConfig]);

  const updateDraftBar = (partial: Partial<PlaybackBarConfig>) => {
    setDraftBar((prev) => ({ ...prev, ...partial }));
  };

  const barHasChanges =
    JSON.stringify(draftBar) !== JSON.stringify(activePlaybackBarConfig);

  const handleApplyBar = () => {
    updatePlaybackBarConfig(draftBar);
    savedBarSnapshotRef.current = draftBar;
  };

  const handleCancelBar = () => {
    setDraftBar(savedBarSnapshotRef.current);
  };

  const handleResetBar = () => {
    barResetRequestedRef.current = true;
    resetPlaybackBarForPreset();
  };

  // Draft state for Visualizer customization (live preview + Apply/Cancel/Reset)
  const [draftVis, setDraftVis] = useState<VisualizerConfig>(
    () => activeVisualizerConfig
  );
  const savedVisSnapshotRef = useRef<VisualizerConfig>(activeVisualizerConfig);
  const lastVisPresetRef = useRef(settings.layoutPreset);
  const visResetRequestedRef = useRef(false);

  useEffect(() => {
    if (
      lastVisPresetRef.current !== settings.layoutPreset ||
      visResetRequestedRef.current
    ) {
      lastVisPresetRef.current = settings.layoutPreset;
      visResetRequestedRef.current = false;
      setDraftVis(activeVisualizerConfig);
      savedVisSnapshotRef.current = activeVisualizerConfig;
    }
  }, [settings.layoutPreset, activeVisualizerConfig]);

  const updateDraftVis = (partial: Partial<VisualizerConfig>) => {
    setDraftVis((prev) => ({ ...prev, ...partial }));
  };

  const visHasChanges =
    JSON.stringify(draftVis) !== JSON.stringify(activeVisualizerConfig);

  const handleApplyVis = () => {
    updateVisualizerConfig(draftVis);
    savedVisSnapshotRef.current = draftVis;
  };

  const handleCancelVis = () => {
    setDraftVis(savedVisSnapshotRef.current);
  };

  const handleResetVis = () => {
    visResetRequestedRef.current = true;
    resetVisualizerForPreset();
  };

  const backgroundModes: {
    id: BackgroundMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'visualizer',
      title: 'VYBE Ambient Canvas (Default)',
      desc: 'Fluid animated WebGL gradients driven by true song colors and playback rhythm behind the stage.',
    },
    {
      id: 'static-artwork',
      title: 'Static Artwork Backdrop',
      desc: 'Calm blurred still album artwork tinted by the song palette with zero animated shader GPU load.',
    },
    {
      id: 'video',
      title: 'Local HTML5 Video Background',
      desc: 'Edge-to-edge fullscreen <video> background for local HTML5 video files behind Clock, Lyrics & Queue.',
    },
  ];

  const lyricStyles: {
    id: LyricStylePreset;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'curved-carousel',
      title: 'Curved 3D Cylinder',
      desc: 'Arcing phrases rotating along a vertical 3D cylindrical drum with radial tilt and depth blur.',
    },
    {
      id: 'cinematic-3d',
      title: 'Depth Zoom',
      desc: 'Bold rounded typography surging forward along the Z-axis as older lines recede into deep space.',
    },
    {
      id: 'floating-depth',
      title: 'Floating Cards',
      desc: 'Frosted spatial glass phrase cards with subtle lateral drift and 3D depth separation.',
    },
    {
      id: 'cinematic-reveal',
      title: 'Cinematic Reveal',
      desc: 'Crisp left-to-right mask reveal sweep accented by song luminance.',
    },
    {
      id: 'smooth-flow',
      title: 'Continuous Flow',
      desc: 'Soft editorial typography with calm vertical glide and gentle depth blur on inactive lines.',
    },
    {
      id: 'karaoke-glow',
      title: 'Karaoke Neon',
      desc: 'Energetic neon glow tinted by song accent colors with per-word timing highlight when available.',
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
    currentTrack?.sourceType === 'local' &&
    audioAnalyserAvailable &&
    isPlaying &&
    settings.borderAudioReactive;

  const visualizerReactivityLabel = isRealAnalysis
    ? 'REAL AUDIO ANALYSIS'
    : isPlaying
      ? 'PLAYBACK-SYNCED AMBIENT'
      : 'AMBIENT MOTION';

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-4xl mx-auto vybe-glass-floating rounded-3xl p-6 sm:p-8 space-y-8">
        {/* Header + Category Navigation Tabs */}
        <div className="border-b border-white/10 pb-5 space-y-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Preferences
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Customize interface layouts, playback bar styling, clock typography, lyrics motion, backgrounds, and Spotify sources.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Preferences categories"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SETTINGS_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-white text-zinc-950 font-semibold shadow'
                      : 'vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 1. Interface Layout Presets & Live Preview */}
        {showSection('layout') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Interface Layout
                </h2>
                <p className="text-xs text-zinc-400">
                  Preview any spatial layout before applying, or enter Edit Layout mode to drag, snap, and resize panels per preset.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setVisualMode('normal');
                    setHomeSurfaceMode('stage');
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

            {/* Interactive Layout Preview Stage */}
            <InteractiveLayoutPreviewStage
              inspectedPresetId={inspectedLayoutPreset}
              activePresetId={settings.layoutPreset}
              onApply={(presetId) => setLayoutPreset(presetId)}
              onCancel={() => setInspectedLayoutPreset(settings.layoutPreset)}
              onInspectFullStage={(presetId) => {
                setPreviewLayoutPreset(presetId);
                setVisualMode('normal');
                setHomeSurfaceMode('stage');
                navigateTo('home');
              }}
            />

            {/* Informative Layout Cards with Preview + Apply */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {LAYOUT_PRESETS.map((preset) => {
                const active = settings.layoutPreset === preset.id;
                const inspected = inspectedLayoutPreset === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`p-3.5 rounded-2xl transition-all border flex flex-col justify-between gap-3 ${
                      active
                        ? 'bg-white/14 border-white/40 shadow-lg'
                        : inspected
                          ? 'bg-white/10 border-amber-300/45'
                          : 'vybe-glass-subtle border-white/10 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <LayoutPresetMiniPreview presetId={preset.id} compact />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">
                            {preset.name}
                          </p>
                          {active ? (
                            <span className="text-[10px] font-semibold text-emerald-300">
                              Active
                            </span>
                          ) : inspected ? (
                            <span className="text-[10px] font-semibold text-amber-300">
                              Previewing
                            </span>
                          ) : preset.recommended ? (
                            <span className="text-[10px] font-medium text-amber-300/85">
                              Recommended
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-zinc-300/85 mt-0.5">
                          {preset.tagline}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                          {preset.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => setInspectedLayoutPreset(preset.id)}
                        className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                          inspected
                            ? 'bg-white/15 text-white'
                            : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/12'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLayoutPreset(preset.id)}
                        disabled={active}
                        className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-200 cursor-default'
                            : 'bg-white text-zinc-950 hover:bg-zinc-200'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span>{active ? 'Applied' : 'Apply'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {(settings.layoutPreset === 'orbit-player' ||
              inspectedLayoutPreset === 'orbit-player') && (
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
                      settings.orbitProgressRing
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}
          </section>
        )}

        {/* 2. Playback Bar Customization (Live Preview + Apply/Cancel/Reset per Preset) */}
        {showSection('playback-bar') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-base font-semibold text-white">
                    Playback Bar Customization
                  </h2>
                  {barHasChanges && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                      Unsaved changes
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Live preview &amp; per-layout defaults saved independently for{' '}
                  <span className="text-zinc-200 font-medium">
                    {
                      LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset)
                        ?.name
                    }
                  </span>
                  .
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelBar}
                  disabled={!barHasChanges}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyBar}
                  disabled={!barHasChanges}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetBar}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Bar</span>
                </button>
              </div>
            </div>

            {/* Live Interactive Playback Bar Stage Preview */}
            <div
              data-testid="live-playback-bar-preview"
              className="relative rounded-2xl border border-white/15 overflow-hidden min-h-[175px] flex flex-col items-center justify-end p-5 gap-2.5"
              style={{
                background:
                  'radial-gradient(ellipse at 25% 30%, rgba(var(--vybe-primary), 0.35) 0%, transparent 62%), radial-gradient(ellipse at 78% 70%, rgba(var(--vybe-glow), 0.28) 0%, transparent 60%), #070910',
              }}
            >
              {currentTrack?.artwork && (
                <img
                  src={currentTrack.artwork}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
                />
              )}
              <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/45 text-zinc-300 border border-white/10 backdrop-blur-md">
                Live Playback Bar Preview · {Math.round(draftBar.widthPct)}% ×{' '}
                {draftBar.heightPx}px
              </span>
              <div className="relative z-10 w-full flex flex-col items-center gap-2 pt-6">
                <PlaybackProgressBar configOverride={draftBar} previewMode />
                <PlaybackControlsCapsule
                  configOverride={draftBar}
                  previewMode
                />
              </div>
            </div>

            {/* Playback Bar Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {PLAYBACK_BAR_PRESETS.map((barOpt) => {
                const active = draftBar.preset === barOpt.id;
                return (
                  <button
                    key={barOpt.id}
                    type="button"
                    onClick={() =>
                      updateDraftBar({
                        preset: barOpt.id,
                        ...barOpt.defaults,
                      })
                    }
                    className={`p-3.5 rounded-2xl text-left transition-all border ${
                      active
                        ? 'bg-white/15 border-white/35 shadow-lg'
                        : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">
                      {barOpt.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      {barOpt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Grouped Playback Bar Fine Controls */}
            <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
              {/* Dimensions, Transparency, Glass & Radius */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Bar width</span>
                    <span className="font-mono-tabular">{draftBar.widthPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={48}
                    max={94}
                    value={draftBar.widthPct}
                    onChange={(e) =>
                      updateDraftBar({ widthPct: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Bar height</span>
                    <span className="font-mono-tabular">{draftBar.heightPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={44}
                    max={78}
                    value={draftBar.heightPx}
                    onChange={(e) =>
                      updateDraftBar({ heightPx: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <div className="space-y-1 text-xs text-zinc-300">
                  <div className="flex items-center justify-between">
                    <span>Corner radius</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular">
                        {draftBar.cornerRadius >= 100
                          ? 'Pill'
                          : `${draftBar.cornerRadius}px`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraftBar({
                            cornerRadius:
                              draftBar.cornerRadius >= 100 ? 18 : 999,
                          })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          draftBar.cornerRadius >= 100
                            ? 'bg-white/25 text-white'
                            : 'bg-white/10 text-zinc-300'
                        }`}
                      >
                        Pill
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={
                      draftBar.cornerRadius >= 100 ? 36 : draftBar.cornerRadius
                    }
                    onChange={(e) =>
                      updateDraftBar({ cornerRadius: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </div>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Background transparency</span>
                    <span className="font-mono-tabular">
                      {draftBar.transparency}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftBar.transparency}
                    onChange={(e) =>
                      updateDraftBar({ transparency: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Glass blur intensity</span>
                    <span className="font-mono-tabular">
                      {draftBar.glassIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftBar.glassIntensity}
                    onChange={(e) =>
                      updateDraftBar({ glassIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Shadow intensity</span>
                    <span className="font-mono-tabular">
                      {draftBar.shadowIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftBar.shadowIntensity}
                    onChange={(e) =>
                      updateDraftBar({
                        shadowIntensity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Accent glow intensity</span>
                    <span className="font-mono-tabular">
                      {draftBar.glowIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftBar.glowIntensity}
                    onChange={(e) =>
                      updateDraftBar({ glowIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>
              </div>

              {/* Layout, Spacing, Artwork Size, Info Alignment & Typography */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Control spacing
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      ['compact', 'balanced', 'spacious'] as PlaybackBarSpacing[]
                    ).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => updateDraftBar({ spacing: sp })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                          draftBar.spacing === sp
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Artwork thumbnail
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'sm', label: 'Small' },
                        { id: 'md', label: 'Medium' },
                        { id: 'lg', label: 'Large' },
                      ] as { id: PlaybackBarArtworkSize; label: string }[]
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => updateDraftBar({ artworkSize: sz.id })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.artworkSize === sz.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Track info alignment
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(['left', 'center'] as PlaybackBarInfoAlign[]).map(
                      (al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => updateDraftBar({ infoAlign: al })}
                          className={`px-3 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                            draftBar.infoAlign === al
                              ? 'bg-white/20 text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {al}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Typography
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      ['modern', 'editorial', 'mono'] as PlaybackBarTypography[]
                    ).map((typ) => (
                      <button
                        key={typ}
                        type="button"
                        onClick={() => updateDraftBar({ typography: typ })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                          draftBar.typography === typ
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {typ}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Bar density
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(['compact', 'expanded'] as PlaybackBarDensity[]).map(
                      (den) => (
                        <button
                          key={den}
                          type="button"
                          onClick={() => updateDraftBar({ density: den })}
                          className={`px-3 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                            draftBar.density === den
                              ? 'bg-white/20 text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {den}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    Button style
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(['soft', 'outlined', 'solid'] as PlaybackBarButtonStyle[]).map(
                      (bs) => (
                        <button
                          key={bs}
                          type="button"
                          onClick={() => updateDraftBar({ buttonStyle: bs })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                            draftBar.buttonStyle === bs
                              ? 'bg-white/20 text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {bs}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Progress Style & Accent Source */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-white mr-1">
                    Progress bar style
                  </span>
                  {(
                    [
                      { id: 'line', label: 'Line' },
                      { id: 'glow', label: 'Glow' },
                      { id: 'segmented', label: 'Segmented' },
                      { id: 'integrated', label: 'Integrated' },
                    ] as { id: PlaybackBarProgressStyle; label: string }[]
                  ).map((ps) => (
                    <button
                      key={ps.id}
                      type="button"
                      onClick={() => updateDraftBar({ progressStyle: ps.id })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                        draftBar.progressStyle === ps.id
                          ? 'bg-white/20 text-white'
                          : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ps.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-white mr-1">
                    Accent color
                  </span>
                  {(
                    [
                      { id: 'song', label: 'Song Theme' },
                      { id: 'artwork', label: 'Artwork' },
                      { id: 'custom', label: 'Custom' },
                    ] as { id: PlaybackBarAccentSource; label: string }[]
                  ).map((ac) => (
                    <button
                      key={ac.id}
                      type="button"
                      onClick={() => updateDraftBar({ accentSource: ac.id })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                        draftBar.accentSource === ac.id
                          ? 'bg-white/20 text-white'
                          : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ac.label}
                    </button>
                  ))}
                  {draftBar.accentSource === 'custom' && (
                    <input
                      type="color"
                      aria-label="Custom playback bar hex color"
                      value={draftBar.customAccentColor}
                      onChange={(e) =>
                        updateDraftBar({ customAccentColor: e.target.value })
                      }
                      className="w-8 h-7 rounded cursor-pointer bg-transparent border border-white/20"
                    />
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 2b. Visualizer Customization (Live Preview + Apply/Cancel/Reset per Preset) */}
        {showSection('visualizer') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-base font-semibold text-white">
                    Visualizer Environment
                  </h2>
                  {visHasChanges && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                      Unsaved changes
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Live shader preview &amp; visual tuning saved per{' '}
                  <span className="text-zinc-200 font-medium">
                    {
                      LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset)
                        ?.name
                    }
                  </span>{' '}
                  preset. Performance profiles affect shader rendering only, never Spotify audio quality.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelVis}
                  disabled={!visHasChanges}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyVis}
                  disabled={!visHasChanges}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetVis}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Visualizer</span>
                </button>
              </div>
            </div>

            {/* Live Interactive Visualizer Preview Stage */}
            <div
              data-testid="live-visualizer-preview"
              className="relative rounded-2xl border border-white/15 overflow-hidden min-h-[230px] flex items-center justify-center bg-[#040509]"
            >
              <ImmersiveMusicCanvas configOverride={draftVis} previewMode />
              <div className="relative z-10 pointer-events-none flex flex-col items-center text-center px-4">
                {draftVis.enabled ? (
                  <div className="vybe-glass-subtle px-3.5 py-2 rounded-xl border border-white/15 backdrop-blur-md">
                    <p className="text-xs font-semibold text-white">
                      {draftVis.presentation === 'centered'
                        ? 'Centered 1:1 Visualizer Frame'
                        : 'Fullscreen Immersive Canvas'}
                    </p>
                    <p className="text-[11px] text-zinc-300 mt-0.5">
                      {visualizerReactivityLabel} ·{' '}
                      <span className="capitalize">{draftVis.performanceProfile}</span>{' '}
                      profile
                    </p>
                  </div>
                ) : (
                  <div className="vybe-glass-subtle px-4 py-2.5 rounded-xl border border-white/15 text-xs text-zinc-300">
                    Visualizer disabled — Obsidian backdrop active (zero shader GPU load)
                  </div>
                )}
              </div>
              <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/50 text-zinc-200 border border-white/10 backdrop-blur-md">
                Live Visualizer Preview
              </span>
              <span
                className={`absolute top-3 right-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold bg-black/50 border border-white/10 backdrop-blur-md ${
                  isRealAnalysis ? 'text-emerald-300' : 'text-amber-200'
                }`}
              >
                {visualizerReactivityLabel}
              </span>
            </div>

            <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
              {/* Enable + Presentation + Performance Profile */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Enable music visualizer
                    </p>
                    <p className="text-xs text-zinc-400">
                      Turn off for pure dark backdrop with zero shader GPU/CPU work
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftVis.enabled}
                    onClick={() =>
                      updateDraftVis({ enabled: !draftVis.enabled })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      draftVis.enabled ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draftVis.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Presentation layout
                    </p>
                    <p className="text-xs text-zinc-400">
                      Fullscreen canvas or centered 1:1 visual frame
                    </p>
                  </div>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        { id: 'fullscreen', label: 'Fullscreen' },
                        { id: 'centered', label: 'Centered 1:1' },
                      ] as { id: VisualizerPresentation; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateDraftVis({ presentation: opt.id })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          draftVis.presentation === opt.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Performance profile
                    </p>
                    <p className="text-xs text-zinc-400">
                      Tunes shader resolution &amp; detail only (never audio bitrate)
                    </p>
                  </div>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        { id: 'performance', label: 'Performance' },
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'quality', label: 'Quality' },
                      ] as { id: VisualizerPerformanceProfile; label: string }[]
                    ).map((prof) => (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() =>
                          updateDraftVis({ performanceProfile: prof.id })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draftVis.performanceProfile === prof.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {prof.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Reduced motion
                    </p>
                    <p className="text-xs text-zinc-400">
                      Follow OS preference or override visualizer motion
                    </p>
                  </div>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        { id: 'system', label: 'System' },
                        { id: 'always', label: 'Always' },
                        { id: 'off', label: 'Full' },
                      ] as { id: VisualizerReducedMotionMode; label: string }[]
                    ).map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() =>
                          updateDraftVis({ reducedMotionMode: rm.id })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draftVis.reducedMotionMode === rm.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {rm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Centered Frame Tuning (shown when Centered 1:1 selected) */}
              {draftVis.presentation === 'centered' && (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white/[0.02]">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Centered frame size</span>
                      <span className="font-mono-tabular">
                        {draftVis.centeredSizePx}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={240}
                      max={560}
                      value={draftVis.centeredSizePx}
                      onChange={(e) =>
                        updateDraftVis({
                          centeredSizePx: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Corner radius</span>
                      <span className="font-mono-tabular">
                        {draftVis.centeredRadiusPx}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={64}
                      value={draftVis.centeredRadiusPx}
                      onChange={(e) =>
                        updateDraftVis({
                          centeredRadiusPx: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-white">
                        Glass frame border
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Subtle rim &amp; glow shadow
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftVis.centeredGlassFrame}
                      onClick={() =>
                        updateDraftVis({
                          centeredGlassFrame: !draftVis.centeredGlassFrame,
                        })
                      }
                      className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                        draftVis.centeredGlassFrame ? 'bg-white/80' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                          draftVis.centeredGlassFrame
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* Fluid Shader, Particle & Color Tuning */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Animation intensity</span>
                    <span className="font-mono-tabular">
                      {draftVis.intensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVis.intensity}
                    onChange={(e) =>
                      updateDraftVis({ intensity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Motion speed</span>
                    <span className="font-mono-tabular">{draftVis.speed}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={160}
                    value={draftVis.speed}
                    onChange={(e) =>
                      updateDraftVis({ speed: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Particle density</span>
                    <span className="font-mono-tabular">
                      {draftVis.particleDensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVis.particleDensity}
                    onChange={(e) =>
                      updateDraftVis({
                        particleDensity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Wave smoothness</span>
                    <span className="font-mono-tabular">
                      {draftVis.waveSmoothness}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVis.waveSmoothness}
                    onChange={(e) =>
                      updateDraftVis({
                        waveSmoothness: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Glow intensity</span>
                    <span className="font-mono-tabular">
                      {draftVis.glowIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVis.glowIntensity}
                    onChange={(e) =>
                      updateDraftVis({ glowIntensity: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Background blur</span>
                    <span className="font-mono-tabular">
                      {draftVis.blurPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={draftVis.blurPx}
                    onChange={(e) =>
                      updateDraftVis({ blurPx: Number(e.target.value) })
                    }
                    className="w-full accent-white"
                  />
                </label>
              </div>

              {/* Artwork Palette Adaptation & Edge Waves */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-white">
                      Artwork color adaptation
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Extract vivid theme hues from track artwork
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftVis.artworkColorAdaptation}
                    onClick={() =>
                      updateDraftVis({
                        artworkColorAdaptation:
                          !draftVis.artworkColorAdaptation,
                      })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                      draftVis.artworkColorAdaptation
                        ? 'bg-white/80'
                        : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                        draftVis.artworkColorAdaptation
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-white">
                      Perimeter edge waves
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Ultra-thin neon waveform border lines
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftVis.edgeWavesVisible}
                    onClick={() =>
                      updateDraftVis({
                        edgeWavesVisible: !draftVis.edgeWavesVisible,
                      })
                    }
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                      draftVis.edgeWavesVisible ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                        draftVis.edgeWavesVisible
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>Edge-wave intensity</span>
                    <span className="font-mono-tabular">
                      {draftVis.edgeWaveIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVis.edgeWaveIntensity}
                    onChange={(e) =>
                      updateDraftVis({
                        edgeWaveIntensity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-white"
                  />
                </label>
              </div>
            </div>
          </section>
        )}

        {/* 3. Background Mode */}
        {showSection('background') && (
          <section className="space-y-3">
            <h2 className="font-display text-base font-semibold text-white">
              Background Mode
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    <p className="text-sm font-semibold text-white">
                      {mode.title}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      {mode.desc}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Spotify Canvas &amp; background architecture: Official Spotify Canvas looping track videos are not exposed by Spotify&apos;s public Web API, so VYBE pairs Spotify playback with its live artwork-adaptive Ambient Canvas, Centered 1:1 Visualizer Frame (in the Visualizer tab), Static Artwork Backdrop, or local HTML5 videos (.mp4, .webm, .mov).
            </p>
          </section>
        )}

        {/* 4. Lyrics Appearance */}
        {showSection('lyrics') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">
                Lyrics Appearance
              </h2>
              <span className="text-[11px] text-zinc-400">
                Updates all lyric views immediately without interrupting playback
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {lyricStyles.map((preset) => {
                const active = settings.lyricsStyle === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateSettings({ lyricsStyle: preset.id })}
                    className={`p-3 rounded-2xl text-left transition-all border flex flex-col gap-2.5 ${
                      active
                        ? 'bg-white/15 border-white/35 shadow-lg'
                        : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                    }`}
                  >
                    <LyricStyleAnimatedPreview styleId={preset.id} compact />
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white">
                          {preset.title}
                        </p>
                        {active && (
                          <span className="text-[10px] font-semibold text-emerald-300">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                        {preset.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Selected Lyrics Style Preview */}
            <div className="rounded-2xl border border-white/10 p-4 space-y-2.5 bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-widest text-zinc-400">
                  Active Style Animation Preview ·{' '}
                  <span className="text-white font-semibold">
                    {lyricStyles.find((s) => s.id === settings.lyricsStyle)
                      ?.title || settings.lyricsStyle}
                  </span>
                </p>
                <span className="text-[11px] text-zinc-400">
                  Intensity: {settings.lyricsAnimationIntensity}
                </span>
              </div>
              <LyricStyleAnimatedPreview styleId={settings.lyricsStyle} />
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
        )}

        {/* 5. Clock Appearance (Live Preview + Apply/Cancel/Reset per Preset) */}
        {showSection('clock') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-base font-semibold text-white">
                    Clock Appearance
                  </h2>
                  {clockHasChanges && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                      Unsaved changes
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Live preview &amp; customization saved independently for{' '}
                  <span className="text-zinc-200 font-medium">
                    {
                      LAYOUT_PRESETS.find((p) => p.id === settings.layoutPreset)
                        ?.name
                    }
                  </span>
                  .
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelClock}
                  disabled={!clockHasChanges}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyClock}
                  disabled={!clockHasChanges}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetClock}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Clock</span>
                </button>
              </div>
            </div>

            {/* Live Interactive Clock Stage Preview */}
            <div
              data-testid="live-clock-preview"
              className="relative rounded-2xl border border-white/15 overflow-hidden min-h-[210px] sm:min-h-[240px] flex items-center justify-center p-6"
              style={{
                background:
                  'radial-gradient(ellipse at 25% 30%, rgba(var(--vybe-primary), 0.38) 0%, transparent 62%), radial-gradient(ellipse at 78% 70%, rgba(var(--vybe-glow), 0.30) 0%, transparent 60%), #070910',
              }}
            >
              {currentTrack?.artwork && (
                <img
                  src={currentTrack.artwork}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
                />
              )}
              <div className="relative z-10 w-full flex items-center justify-center">
                {draftClock.visible ? (
                  <LargeClock configOverride={draftClock} previewMode />
                ) : (
                  <div className="text-center py-8 text-xs text-zinc-400">
                    Clock is hidden for this preset. Enable &ldquo;Show clock&rdquo; below to preview.
                  </div>
                )}
              </div>
              <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/45 text-zinc-300 border border-white/10 backdrop-blur-md">
                Live Preview
              </span>
            </div>

            {/* 6 Typography Styles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {CLOCK_FONT_STYLES.map((styleOpt) => {
                const active = draftClock.fontStyle === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => updateDraftClock({ fontStyle: styleOpt.id })}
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
                    <p className="text-xs text-zinc-400">
                      Toggle clock visibility
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftClock.visible}
                    onClick={() =>
                      updateDraftClock({ visible: !draftClock.visible })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      draftClock.visible ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draftClock.visible ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    Time format
                  </span>
                  <div className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(['12h', '24h'] as ClockFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => updateDraftClock({ format: fmt })}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draftClock.format === fmt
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
                  <span className="text-sm font-medium text-white">
                    Show seconds
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftClock.showSeconds}
                    onClick={() =>
                      updateDraftClock({
                        showSeconds: !draftClock.showSeconds,
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      draftClock.showSeconds ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draftClock.showSeconds
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    Show date
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftClock.showDate}
                    onClick={() =>
                      updateDraftClock({ showDate: !draftClock.showDate })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      draftClock.showDate ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draftClock.showDate ? 'translate-x-5' : 'translate-x-0'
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
                    {(
                      ['small', 'medium', 'large', 'xlarge'] as ClockSizePreset[]
                    ).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateDraftClock({
                            sizePreset: sz,
                            fontSizePx: CLOCK_SIZE_PRESET_PX[sz],
                          })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                          draftClock.sizePreset === sz
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Font size</span>
                      <span className="font-mono-tabular">
                        {draftClock.fontSizePx}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={180}
                      value={draftClock.fontSizePx}
                      onChange={(e) =>
                        updateDraftClock({ fontSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Letter spacing</span>
                      <span className="font-mono-tabular">
                        {draftClock.letterSpacingEm.toFixed(2)}em
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.04}
                      max={0.24}
                      step={0.01}
                      value={draftClock.letterSpacingEm}
                      onChange={(e) =>
                        updateDraftClock({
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
                        {draftClock.lineHeight.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.78}
                      max={1.25}
                      step={0.02}
                      value={draftClock.lineHeight}
                      onChange={(e) =>
                        updateDraftClock({ lineHeight: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Horizontal scale</span>
                      <span className="font-mono-tabular">
                        {draftClock.scaleX.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={draftClock.scaleX}
                      onChange={(e) =>
                        updateDraftClock({ scaleX: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Vertical scale</span>
                      <span className="font-mono-tabular">
                        {draftClock.scaleY.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={draftClock.scaleY}
                      onChange={(e) =>
                        updateDraftClock({ scaleY: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Date size</span>
                      <span className="font-mono-tabular">
                        {draftClock.dateSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={20}
                      value={draftClock.dateSize}
                      onChange={(e) =>
                        updateDraftClock({ dateSize: Number(e.target.value) })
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
                        onClick={() => updateDraftClock({ colorSource: cs.id })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draftClock.colorSource === cs.id
                            ? 'bg-white/20 text-white'
                            : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {cs.label}
                      </button>
                    ))}
                    {draftClock.colorSource === 'custom' && (
                      <input
                        type="color"
                        aria-label="Custom clock hex color"
                        value={draftClock.customColor}
                        onChange={(e) =>
                          updateDraftClock({ customColor: e.target.value })
                        }
                        className="w-8 h-7 rounded cursor-pointer bg-transparent border border-white/20"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftClock.gradientText}
                        onChange={(e) =>
                          updateDraftClock({ gradientText: e.target.checked })
                        }
                        className="accent-white rounded"
                      />
                      <span>Gradient text</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftClock.glassPanel}
                        onChange={(e) =>
                          updateDraftClock({ glassPanel: e.target.checked })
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
                      <span className="font-mono-tabular">
                        {draftClock.opacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={draftClock.opacity}
                      onChange={(e) =>
                        updateDraftClock({ opacity: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Soft glow</span>
                      <span className="font-mono-tabular">
                        {draftClock.glowIntensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftClock.glowIntensity}
                      onChange={(e) =>
                        updateDraftClock({
                          glowIntensity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Shadow depth</span>
                      <span className="font-mono-tabular">
                        {draftClock.shadowDepth}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftClock.shadowDepth}
                      onChange={(e) =>
                        updateDraftClock({
                          shadowDepth: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>3D extrusion</span>
                      <span className="font-mono-tabular">
                        {draftClock.extrusion}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftClock.extrusion}
                      onChange={(e) =>
                        updateDraftClock({ extrusion: Number(e.target.value) })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>Mirror reflection</span>
                      <span className="font-mono-tabular">
                        {draftClock.reflectionIntensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftClock.reflectionIntensity}
                      onChange={(e) =>
                        updateDraftClock({
                          reflectionIntensity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>
                        {draftClock.glassPanel
                          ? 'Glass transparency'
                          : 'Backdrop contrast'}
                      </span>
                      <span className="font-mono-tabular">
                        {draftClock.glassPanel
                          ? draftClock.glassTransparency
                          : draftClock.backdropContrast}
                        %
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={
                        draftClock.glassPanel
                          ? draftClock.glassTransparency
                          : draftClock.backdropContrast
                      }
                      onChange={(e) =>
                        updateDraftClock(
                          draftClock.glassPanel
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
        )}

        {/* 6. Interface Visibility, Reactive Borders, Music Sources & Diagnostics */}
        {showSection('interface-audio') && (
          <>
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
                      <p className="text-sm font-semibold text-white">
                        {mode.title}
                      </p>
                      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                        {mode.desc}
                      </p>
                    </button>
                  );
                })}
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
                        settings.borderEnabled
                          ? 'translate-x-5'
                          : 'translate-x-0'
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
                        {visualizerReactivityLabel}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {currentTrack?.sourceType === 'spotify'
                        ? 'Spotify Web Playback SDK uses protected DRM audio; edge waves run smooth motion synced cleanly to playback state without faking spectrum meters.'
                        : isRealAnalysis
                          ? 'Web Audio AnalyserNode active — driving bass displacement, mid/treble ripples, RMS glow, and transient pulses.'
                          : 'Uses Web Audio AnalyserNode for local audio & HTML5 video playback; calm ambient motion during Spotify playback or pause.'}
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
                      settings.borderAudioReactive
                        ? 'bg-white/80'
                        : 'bg-white/15'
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
                      Edge intensity
                    </p>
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
                        updateSettings({
                          borderIntensity: Number(e.target.value),
                        })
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
                    <p className="text-sm font-medium text-white">
                      Glow intensity
                    </p>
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
                    <p className="text-sm font-medium text-white">
                      Wave amplitude
                    </p>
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
                      settings.showAudioDiagnostic
                        ? 'bg-white/80'
                        : 'bg-white/15'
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
                    <p className="text-sm font-medium text-white">
                      Reduced motion
                    </p>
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
                        settings.reducedMotion
                          ? 'translate-x-5'
                          : 'translate-x-0'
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
                        { id: 'all', label: 'All' },
                        { id: 'spotify', label: 'Spotify' },
                        { id: 'local', label: 'Local Files' },
                      ] as { id: MusicSourceFilter; label: string }[]
                    ).map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() =>
                          updateSettings({ activeMusicSource: src.id })
                        }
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
                {providers.map((provider) => {
                  const capEntries = [
                    { key: 'search', label: 'Search' },
                    { key: 'metadata', label: 'Metadata' },
                    { key: 'artwork', label: 'Artwork' },
                    { key: 'artistProfiles', label: 'Artists' },
                    { key: 'albumDiscovery', label: 'Albums' },
                    { key: 'playback', label: 'Playback' },
                  ] as const;

                  return (
                    <div
                      key={provider.id}
                      className="vybe-glass-subtle rounded-2xl p-4 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-white">
                            {provider.name}
                          </p>
                          <span
                            className={`text-[11px] font-medium ${
                              provider.status === 'connected'
                                ? 'text-emerald-300'
                                : provider.status === 'pending-configuration'
                                  ? 'text-amber-300'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {provider.status === 'connected'
                              ? 'Connected'
                              : provider.status === 'pending-configuration'
                                ? 'Pending Config'
                                : 'Not Configured'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {provider.description}
                        </p>
                        {provider.id === 'spotify' &&
                          provider.configReason &&
                          !spotifyStatus?.authenticated && (
                            <p className="text-[11px] text-amber-200/85 leading-snug">
                              {provider.configReason}
                            </p>
                          )}
                      </div>

                      <div className="space-y-2 pt-2 border-t border-white/10">
                        {provider.id === 'spotify' && (
                          <div className="space-y-1.5">
                            {spotifyStatus?.authenticated ? (
                              <div className="space-y-1.5">
                                <p className="text-[11px] text-emerald-200/90">
                                  Account:{' '}
                                  {spotifyStatus.displayName || 'Spotify User'}{' '}
                                  ·{' '}
                                  {spotifyStatus.product === 'premium'
                                    ? 'Premium'
                                    : spotifyStatus.product || 'Free'}
                                </p>
                                {spotifyStatus.needsScopeReconnect && (
                                  <button
                                    type="button"
                                    onClick={handleSpotifyConnect}
                                    disabled={spotifyBusy}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-50 transition-colors"
                                  >
                                    Reconnect for Full Discovery Scopes
                                  </button>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={handleSpotifyConnect}
                                    disabled={spotifyBusy}
                                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 disabled:opacity-50 transition-colors"
                                  >
                                    Reconnect
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSpotifyRefresh}
                                    disabled={spotifyBusy}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 disabled:opacity-50 transition-colors"
                                  >
                                    Refresh
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSpotifyDisconnect}
                                    disabled={spotifyBusy}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-rose-500/20 text-zinc-100 hover:text-rose-100 disabled:opacity-50 transition-colors"
                                  >
                                    {spotifyBusy ? 'Working...' : 'Disconnect'}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={handleSpotifyConnect}
                                disabled={
                                  !spotifyStatus?.configured || spotifyBusy
                                }
                                title={
                                  spotifyStatus?.configured
                                    ? 'Connect Spotify account via OAuth PKCE'
                                    : `Missing server env vars: ${(
                                        spotifyStatus?.missingEnvVars ||
                                        spotifyStatus?.requiredEnvVars || [
                                          'SPOTIFY_CLIENT_ID',
                                          'SPOTIFY_REDIRECT_URI',
                                        ]
                                      ).join(', ')}`
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 disabled:bg-white/[0.05] disabled:text-zinc-400 disabled:cursor-not-allowed transition-colors"
                              >
                                {spotifyBusy
                                  ? 'Opening Spotify...'
                                  : spotifyStatus?.configured
                                    ? 'Connect Spotify'
                                    : `Missing ${
                                        spotifyStatus?.missingEnvVars?.join(
                                          ' & '
                                        ) || 'Server Config'
                                      }`}
                              </button>
                            )}
                            {spotifyActionMsg && (
                              <p className="text-[10px] text-zinc-300">
                                {spotifyActionMsg}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1">
                          {capEntries.map(({ key, label }) => {
                            const supported = provider.capabilityDetails[key];
                            return (
                              <span
                                key={key}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                  supported
                                    ? 'bg-white/10 text-zinc-200'
                                    : 'bg-white/[0.03] text-zinc-500 line-through'
                                }`}
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                        <p className="text-[10px] text-zinc-400">
                          Auth: {provider.authRequirement}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Cross-Browser DRM Compatibility & Spotify Connect Fallback */}
              <div
                data-testid="spotify-compatibility-card"
                className="vybe-glass-subtle rounded-2xl p-4 sm:p-5 space-y-4 border border-white/10"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ShieldAlert
                        className={`w-4 h-4 ${
                          spotifyCompatibility.drmSupported
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      />
                      <h3 className="text-sm font-semibold text-white">
                        Browser Playback Compatibility &amp; Spotify Connect
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono-tabular font-semibold ${
                          spotifyCompatibility.drmSupported
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {spotifyCompatibility.browserName} ·{' '}
                        {spotifyCompatibility.drmSupported
                          ? 'Widevine EME Ready'
                          : 'DRM Unavailable'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300/90 leading-relaxed max-w-2xl">
                      {spotifyCompatibility.drmSupported
                        ? 'Your browser supports Widevine Encrypted Media Extensions (EME) for direct Spotify Premium Web Playback, plus Spotify Connect remote device control.'
                        : spotifyCompatibility.reason ||
                          `${spotifyCompatibility.browserName} cannot initialize DRM-protected Spotify Web Playback in-browser. Catalog search, playlists, lyrics, 30s previews, Spotify Connect, and Open in Spotify remain fully functional.`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshSpotifyCompatibility()}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Re-check DRM</span>
                    </button>
                    <a
                      href={
                        currentTrack?.externalUrl || 'https://open.spotify.com/'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/25 transition-colors"
                    >
                      <span>Open in Spotify</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {spotifyStatus?.authenticated && (
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-white">
                        <MonitorSpeaker className="w-4 h-4 text-zinc-300" />
                        <span>Spotify Connect Devices</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void refreshSpotifyDevices()}
                        disabled={spotifyDevicesLoading}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${
                            spotifyDevicesLoading ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Refresh Devices</span>
                      </button>
                    </div>

                    {spotifyDevices.length === 0 ? (
                      <p className="text-xs text-zinc-400">
                        No active Spotify Connect devices found. Open Spotify on your desktop app, phone, or speaker once, then click Refresh Devices.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {spotifyDevices.map((dev) => {
                          const isSelected = selectedConnectDeviceId === dev.id;
                          return (
                            <div
                              key={dev.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                                dev.isActive || isSelected
                                  ? 'bg-emerald-500/12 border-emerald-400/35 text-white'
                                  : 'bg-white/[0.04] border-white/10 text-zinc-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-medium truncate">
                                  {dev.name}
                                </p>
                                <p className="text-[10px] text-zinc-400">
                                  {dev.type}
                                  {dev.isActive ? ' · Active' : ''}
                                  {dev.isRestricted ? ' · Restricted' : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={dev.isRestricted}
                                onClick={() => {
                                  setSelectedConnectDeviceId(dev.id);
                                  if (currentTrack?.spotifyUri) {
                                    void playOnConnectDevice(
                                      currentTrack,
                                      dev.id
                                    );
                                  } else {
                                    void transferToConnectDevice(dev.id, true);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white disabled:opacity-40 shrink-0 transition-colors"
                              >
                                {currentTrack?.spotifyUri ? 'Play Here' : 'Use'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Collapsible Developer Diagnostics */}
            <section className="space-y-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setDiagOpen((o) => !o)}
                aria-expanded={diagOpen}
                className="w-full flex items-center justify-between gap-3 py-1 text-left group"
              >
                <div className="flex items-center gap-2.5">
                  <Activity className="w-4 h-4 text-zinc-400 group-hover:text-white transition-colors" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Developer Diagnostics
                    </h2>
                    <p className="text-xs text-zinc-400">
                      API quota consumption, persistent cache efficiency, deduplication, and provider readiness (no secrets exposed).
                    </p>
                  </div>
                </div>
                <span className="p-1.5 rounded-lg bg-white/[0.06] text-zinc-300">
                  {diagOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {diagOpen && (
                <div className="vybe-glass-subtle rounded-2xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-zinc-300">
                      Active Music Source:{' '}
                      <strong className="text-white">
                        {settings.activeMusicSource}
                      </strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={loadDiagnostics}
                        disabled={diagLoading}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await clearAllPersistentCache();
                          setCacheClearedNote(
                            'Local IndexedDB cache cleared.'
                          );
                          void loadDiagnostics();
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-rose-500/20 text-zinc-200 hover:text-rose-100 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear Local Cache</span>
                      </button>
                    </div>
                  </div>

                  {cacheClearedNote && (
                    <p className="text-[11px] text-emerald-300">
                      {cacheClearedNote}
                    </p>
                  )}

                  {!diagSnapshot ? (
                    <p className="text-xs text-zinc-400">
                      {diagLoading
                        ? 'Loading telemetry...'
                        : 'Diagnostics unavailable right now.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {/* Spotify OAuth & Permissions */}
                      <div className="rounded-xl bg-black/25 border border-white/10 p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">
                            Spotify Integration
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono-tabular ${
                              diagSnapshot.spotify.authenticated
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : diagSnapshot.spotify.configured
                                  ? 'bg-sky-500/20 text-sky-200'
                                  : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {diagSnapshot.spotify.authenticated
                              ? `AUTHENTICATED (${diagSnapshot.spotify.product || 'account'})`
                              : diagSnapshot.spotify.configured
                                ? 'READY FOR AUTH'
                                : 'MISSING ENV CONFIG'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-1 text-[11px] text-zinc-300 font-mono-tabular">
                          <span className="text-zinc-400">
                            Client ID / Redirect:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.hasClientId
                              ? 'Set'
                              : 'Missing'}{' '}
                            /{' '}
                            {diagSnapshot.spotify.hasRedirectUri
                              ? 'Set'
                              : 'Missing'}
                          </span>
                          <span className="text-zinc-400">
                            Personalization Scope:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.canPersonalize
                              ? 'Granted'
                              : 'Missing'}
                          </span>
                          <span className="text-zinc-400">
                            Library / Follow:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.canModifyLibrary
                              ? 'Yes'
                              : 'No'}{' '}
                            /{' '}
                            {diagSnapshot.spotify.canFollow ? 'Yes' : 'No'}
                          </span>
                          <span className="text-zinc-400">
                            Chrome Playback SDK:
                          </span>
                          <span className="text-right">
                            {spotifySdkReady ? 'Ready' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 pt-1 border-t border-white/10 truncate">
                          Callback: {diagSnapshot.spotify.callbackPath}
                        </p>
                      </div>

                      {/* Server & Client Cache Efficiency */}
                      <div className="rounded-xl bg-black/25 border border-white/10 p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Cache &amp; Deduplication</span>
                          </span>
                          <span className="text-[10px] font-mono-tabular text-zinc-400">
                            {diagSnapshot.client.indexedDbEntries} IDB entries
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-1 text-[11px] text-zinc-300 font-mono-tabular">
                          <span className="text-zinc-400">
                            Server Memory Cache:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.cache.memoryEntries} entries
                          </span>
                          <span className="text-zinc-400">
                            Server In-Flight:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.cache.inflightRequests} active
                          </span>
                          <span className="text-zinc-400">
                            Client IDB Hits / Miss:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.client.cacheHits} /{' '}
                            {diagSnapshot.client.cacheMisses}
                          </span>
                          <span className="text-zinc-400">
                            Client Deduplicated:
                          </span>
                          <span className="text-right">
                            {diagSnapshot.client.duplicatesPrevented}
                          </span>
                        </div>
                        {diagSnapshot.client.lastError && (
                          <p className="text-[11px] text-amber-200 pt-1 border-t border-white/10 truncate">
                            Last Client Notice: {diagSnapshot.client.lastError}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </motion.div>
  );
}
