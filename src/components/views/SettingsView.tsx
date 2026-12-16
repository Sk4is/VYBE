import {
  Activity,
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Eye,
  Film,
  Globe,
  LogOut,
  Mic,
  Minus,
  MonitorSpeaker,
  Move,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MOBILE_CANVAS_LYRICS,
  normalizeMobileCanvasLyricsConfig,
  useVybe,
} from '../../context/VybeContext';
import {
  CLOCK_FONT_STYLES,
  CLOCK_SIZE_PRESET_PX,
  createDefaultClockConfig,
  createDefaultPlaybackBarConfig,
  createDefaultVisualizerConfig,
  getModuleDefaultGeometry,
  LAYOUT_PRESETS,
  MODULE_CONSTRAINTS,
  PLAYBACK_BAR_PRESETS,
} from '../../data/layoutPresets';
import { TranslationKey } from '../../i18n/translations';
import { useTranslation } from '../../i18n/useTranslation';
import { getRegisteredProviders } from '../../services/musicProvider';
import { fetchDiagnosticsSnapshot } from '../../services/musicSearchService';
import { clearAllPersistentCache } from '../../services/persistentCache';
import {
  disconnectSpotify,
  fetchSpotifyStatusStrict,
  refreshSpotifySession,
  startSpotifyAuthPopup,
} from '../../services/spotifyProvider';
import { playVyboCue } from '../../services/vyboSound';
import {
  enumerateVyboAudioInputs,
  subscribeVyboAudioDeviceChanges,
  unlockMicrophoneLabelsWithPermission,
} from '../../services/vyboVoice';
import { PWAInstallSettingsSection } from '../PWAInstallControl';
import { UserAvatar } from '../UserAvatar';
import {
  ALL_LYRIC_STYLE_IDS,
  getActiveFontSupportsWeight,
  getLyricFontCssFamily,
  getLyricStyleMeta,
  isSingleLineOnlyLyricStyle,
  KINETIC_LYRIC_STYLE_IDS,
  LYRIC_FONT_CATALOG,
  resolveLyricStyleConfig,
} from '../../services/kineticLyricsPresets';
import {
  AppLanguage,
  BackgroundMode,
  ClockColorSource,
  ClockConfig,
  ClockFormat,
  ClockSizePreset,
  LayoutPresetId,
  LyricColorMode,
  LyricContrastTreatment,
  LyricFontFamilyId,
  LyricIntensityLevel,
  LyricSizeLevel,
  LyricStyleCustomization,
  LyricStylePreset,
  LyricTextAlign,
  LyricTextPosition,
  MobileCanvasLyricsConfig,
  MobileLyricsAnimationStyle,
  MobileLyricsEmphasis,
  MobileLyricsPosition,
  MobileLyricsSpacing,
  MobileLyricsSpeed,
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
  VybeSettings,
  VyboAudioInputDevice,
} from '../../types/music';
import { ImmersiveMusicCanvas } from '../ImmersiveMusicCanvas';
import { LargeClock } from '../LargeClock';
import {
  InteractiveLayoutPreviewStage,
  LayoutPresetMiniPreview,
} from '../LayoutPreview';
import { LyricStyleAnimatedPreview } from '../LyricsEngine';
import { MobileCanvasLyricsPreview } from '../MobileCanvasLyricsStage';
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

const SETTINGS_TABS: { id: SettingsTabId; labelKey: TranslationKey }[] = [
  { id: 'all', labelKey: 'settings.tabAll' },
  { id: 'layout', labelKey: 'settings.tabLayout' },
  { id: 'playback-bar', labelKey: 'settings.tabPlaybackBar' },
  { id: 'clock', labelKey: 'settings.tabClock' },
  { id: 'lyrics', labelKey: 'settings.tabLyrics' },
  { id: 'visualizer', labelKey: 'settings.tabVisualizer' },
  { id: 'background', labelKey: 'settings.tabBackground' },
  { id: 'interface-audio', labelKey: 'settings.tabInterfaceAudio' },
];

export function SettingsView() {
  const {
    committedSettings,
    setSettingsPreview,
    commitUserSettingsNow,
    resetAllSettings,
    customLayouts,
    activeCustomLayoutId,
    saveCustomLayout,
    applyCustomLayout,
    renameCustomLayout,
    deleteCustomLayout,
    accountSaveStatus,
    accountSaveError,
    flushUserDataNow,
    setVisualMode,
    setHomeSurfaceMode,
    setPreviewLayoutPreset,
    setIsEditingLayout,
    navigateTo,
    goBack,
    setSettingsDirty,
    registerSettingsGuard,
    requestSettingsExitGuard,
    audioAnalyserAvailable,
    spotifyStatus,
    isSpotifyPremium,
    isSpotifyFree,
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
    switchSpotifyAccount,
    currentTrack,
    isPlaying,
    playLocalMediaFile,
    user,
    setAccountModalOpen,
    logout,
  } = useVybe();

  const { t, language, presetCopy, barPresetCopy, clockFontCopy, lyricStyleCopy } =
    useTranslation();

  // Single unified draft across all Settings controls with real-time live preview
  const [draft, setDraft] = useState<VybeSettings>(() => committedSettings);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const lastCommittedRef = useRef<VybeSettings>(committedSettings);
  const forceSyncNextCommitRef = useRef(false);
  const draftRef = useRef<VybeSettings>(draft);
  draftRef.current = draft;
  const committedRef = useRef<VybeSettings>(committedSettings);
  committedRef.current = committedSettings;

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(committedSettings),
    [draft, committedSettings]
  );
  const isDirtyRef = useRef<boolean>(isDirty);
  isDirtyRef.current = isDirty;

  // Sync draft when committedSettings changes externally (e.g. volume/mode/resetAll)
  useEffect(() => {
    const prevCommitted = lastCommittedRef.current;
    if (prevCommitted === committedSettings) return;
    lastCommittedRef.current = committedSettings;
    setDraft((prevDraft) => {
      if (
        forceSyncNextCommitRef.current ||
        JSON.stringify(prevDraft) === JSON.stringify(prevCommitted)
      ) {
        forceSyncNextCommitRef.current = false;
        return committedSettings;
      }
      return prevDraft;
    });
  }, [committedSettings]);

  // Apply live preview of draft across the entire app without committing until Save Changes
  useEffect(() => {
    setSettingsPreview(isDirty ? draft : null);
    setSettingsDirty(isDirty);
    if (!isDirty) setSaveError(null);
  }, [draft, isDirty, setSettingsPreview, setSettingsDirty]);

  // Register navigation/exit guard while Settings is mounted
  useEffect(() => {
    registerSettingsGuard({
      isDirty: () => isDirtyRef.current,
      save: async () => {
        const res = await commitUserSettingsNow(draftRef.current);
        if (res.ok) {
          lastCommittedRef.current = draftRef.current;
          isDirtyRef.current = false;
          setSaveError(null);
        } else {
          setSaveError(res.error || t('settings.unsavedSaveError'));
        }
        return res;
      },
      discard: () => {
        const baseline = committedRef.current;
        draftRef.current = baseline;
        isDirtyRef.current = false;
        setDraft(baseline);
        setInspectedLayoutPreset(baseline.layoutPreset);
        setSettingsPreview(null);
        setSaveError(null);
      },
    });
    return () => {
      registerSettingsGuard(null);
      setSettingsDirty(false);
      setSettingsPreview(null);
    };
  }, [
    registerSettingsGuard,
    commitUserSettingsNow,
    setSettingsPreview,
    setSettingsDirty,
    t,
  ]);

  // Protect browser refresh / tab close when unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Protect browser Back button while unsaved edits exist
  const historySentinelActiveRef = useRef(false);
  useEffect(() => {
    if (!isDirty || typeof window === 'undefined') return;
    if (!historySentinelActiveRef.current) {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), vybeSettingsGuard: true },
          ''
        );
        historySentinelActiveRef.current = true;
      } catch {
        // Ignore history restrictions
      }
    }
    const handlePopState = () => {
      if (isDirtyRef.current) {
        try {
          window.history.pushState(
            { ...(window.history.state || {}), vybeSettingsGuard: true },
            ''
          );
        } catch {
          // Ignore
        }
        requestSettingsExitGuard(() => goBack());
      } else {
        historySentinelActiveRef.current = false;
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isDirty, requestSettingsExitGuard, goBack]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTabId>('all');
  const [confirmResetAllLayouts, setConfirmResetAllLayouts] = useState(false);
  const [confirmResetAllSettings, setConfirmResetAllSettings] = useState(false);
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyActionMsg, setSpotifyActionMsg] = useState<string | null>(null);
  const [confirmSwitchSpotify, setConfirmSwitchSpotify] = useState(false);
  const [spotifyAvatarFailed, setSpotifyAvatarFailed] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagSnapshot, setDiagSnapshot] =
    useState<VybeDiagnosticsSnapshot | null>(null);
  const [cacheClearedNote, setCacheClearedNote] = useState<string | null>(null);

  const [inspectedLayoutPreset, setInspectedLayoutPreset] =
    useState<LayoutPresetId>(() => draft.layoutPreset);
  const [newCustomLayoutName, setNewCustomLayoutName] = useState('');
  const [customLayoutBusyId, setCustomLayoutBusyId] = useState<string | null>(
    null
  );
  const [customLayoutFeedback, setCustomLayoutFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [editingCustomName, setEditingCustomName] = useState('');
  const [vyboMicDevices, setVyboMicDevices] = useState<VyboAudioInputDevice[]>(
    []
  );
  const [vyboMicSupported, setVyboMicSupported] = useState(true);
  const [vyboMicLabelsOk, setVyboMicLabelsOk] = useState(false);
  const [vyboMicError, setVyboMicError] = useState<string | null>(null);
  const [vyboConsentPromptOpen, setVyboConsentPromptOpen] = useState(false);
  const [vyboServerTranscribeReady, setVyboServerTranscribeReady] =
    useState(false);

  useEffect(() => {
    let active = true;
    const syncMics = async () => {
      const res = await enumerateVyboAudioInputs(language);
      if (!active) return;
      setVyboMicSupported(res.supported);
      setVyboMicDevices(res.devices);
      setVyboMicLabelsOk(res.labelsAvailable);
    };
    void syncMics();
    const unsub = subscribeVyboAudioDeviceChanges(() => {
      void syncMics();
    });
    fetch('/api/vybo/status', { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.features) {
          setVyboServerTranscribeReady(Boolean(d.features.serverTranscription));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      unsub();
    };
  }, [language]);

  const handleRefreshVyboMics = async () => {
    setVyboMicError(null);
    const unlock = await unlockMicrophoneLabelsWithPermission();
    if (!unlock.ok) {
      setVyboMicError(
        unlock.errorCode === 'MIC_PERMISSION_DENIED'
          ? t('vybo.settingsMicPermDenied')
          : t('vybo.settingsMicUnsupported')
      );
    }
    const res = await enumerateVyboAudioInputs(language);
    setVyboMicSupported(res.supported);
    setVyboMicDevices(res.devices);
    setVyboMicLabelsOk(res.labelsAvailable);
  };

  useEffect(() => {
    setInspectedLayoutPreset(draft.layoutPreset);
  }, [draft.layoutPreset]);

  const showSection = (tab: Exclude<SettingsTabId, 'all'>) =>
    activeTab === 'all' || activeTab === tab;

  const providers = getRegisteredProviders(spotifyStatus, spotifySdkReady);

  const loadDiagnostics = async () => {
    setDiagLoading(true);
    try {
      const snap = await fetchDiagnosticsSnapshot(draft.activeMusicSource);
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
          res.message || t('settings.spotifyAuthIncompleteMsg')
        );
      } else {
        setSpotifyActionMsg(res.message || t('settings.spotifyConnectedMsg'));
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
    setConfirmSwitchSpotify(false);
    try {
      await disconnectSpotify();
      await refreshSpotifyStatus();
      setSpotifyActionMsg(t('settings.spotifyDisconnectedMsg'));
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleConfirmSwitchSpotify = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyActionMsg(null);
    try {
      const res = await switchSpotifyAccount();
      setConfirmSwitchSpotify(false);
      if (res.cancelled) {
        setSpotifyActionMsg(t('account.spotifySwitchCancelled'));
        return;
      }
      if (!res.ok) {
        setSpotifyActionMsg(res.message || t('account.spotifySwitchCancelled'));
        return;
      }
      const latest = await fetchSpotifyStatusStrict();
      if (latest?.authenticated && latest.displayName) {
        setSpotifyActionMsg(
          t('account.spotifySwitchSuccess', { name: latest.displayName })
        );
      } else {
        setSpotifyActionMsg(t('account.spotifySwitchSuccessGeneric'));
      }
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
          ? t('settings.spotifyRefreshedMsg')
          : t('settings.spotifyRefreshFailMsg')
      );
    } finally {
      setSpotifyBusy(false);
    }
  };

  // Unified draft mutation helpers (live preview immediately, commit on Save Changes)
  const updateDraft = (patch: Partial<VybeSettings>) => {
    setDraft((prev) => {
      const next: VybeSettings = { ...prev, ...patch };
      const preset = next.layoutPreset;
      if (patch.backgroundIntensity !== undefined) {
        const baseVis: VisualizerConfig = {
          ...createDefaultVisualizerConfig(preset),
          ...(next.visualizerByPreset?.[preset] ?? next.visualizer ?? {}),
        };
        const syncedVis: VisualizerConfig = {
          ...baseVis,
          intensity: patch.backgroundIntensity,
        };
        next.visualizer = syncedVis;
        next.visualizerByPreset = {
          ...next.visualizerByPreset,
          [preset]: syncedVis,
        };
      }
      return next;
    });
  };

  // Language switches take effect & persist immediately across navigation, refreshes, and devices
  const handleImmediateLanguageChange = (nextLanguage: AppLanguage) => {
    setDraft((prev) => ({ ...prev, language: nextLanguage }));
    const nextCommitted: VybeSettings = {
      ...committedRef.current,
      language: nextLanguage,
    };
    committedRef.current = nextCommitted;
    lastCommittedRef.current = nextCommitted;
    void commitUserSettingsNow(nextCommitted);
  };

  const selectDraftLayoutPreset = (preset: LayoutPresetId) => {
    setDraft((prev) => {
      const presetClock =
        prev.clockByPreset?.[preset] ?? createDefaultClockConfig(preset);
      const presetVis: VisualizerConfig = {
        ...createDefaultVisualizerConfig(preset),
        ...(prev.visualizerByPreset?.[preset] ?? {}),
      };
      return {
        ...prev,
        layoutPreset: preset,
        activeCustomLayoutId: null,
        showClock: presetClock.visible,
        clockFormat: presetClock.format,
        clockOpacity: presetClock.opacity,
        visualizer: presetVis,
        backgroundIntensity: presetVis.intensity,
      };
    });
    setInspectedLayoutPreset(preset);
  };

  const resetDraftCurrentLayout = () => {
    setDraft((prev) => {
      const nextLayouts = { ...prev.layoutsByPreset };
      delete nextLayouts[prev.layoutPreset];
      return {
        ...prev,
        layoutsByPreset: nextLayouts,
      };
    });
  };

  const resetDraftAllLayouts = () => {
    setDraft((prev) => ({
      ...prev,
      layoutsByPreset: {},
    }));
  };

  // Derived Clock config for active draft preset
  const draftClock: ClockConfig = useMemo(() => {
    const preset = draft.layoutPreset;
    return (
      draft.clockByPreset?.[preset] ?? {
        ...createDefaultClockConfig(preset),
        visible: draft.showClock,
        format: draft.clockFormat,
        opacity: draft.clockOpacity,
      }
    );
  }, [
    draft.layoutPreset,
    draft.clockByPreset,
    draft.showClock,
    draft.clockFormat,
    draft.clockOpacity,
  ]);

  const updateDraftClock = (partial: Partial<ClockConfig>) => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const current: ClockConfig = prev.clockByPreset?.[preset] ?? {
        ...createDefaultClockConfig(preset),
        visible: prev.showClock,
        format: prev.clockFormat,
        opacity: prev.clockOpacity,
      };
      const nextClock: ClockConfig = { ...current, ...partial };
      return {
        ...prev,
        showClock: nextClock.visible,
        clockFormat: nextClock.format,
        clockOpacity: nextClock.opacity,
        clockByPreset: {
          ...prev.clockByPreset,
          [preset]: nextClock,
        },
      };
    });
  };

  const resetDraftClock = () => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const nextClocks = { ...prev.clockByPreset };
      delete nextClocks[preset];
      const nextLayouts = { ...prev.layoutsByPreset };
      if (nextLayouts[preset]) {
        const modMap = { ...nextLayouts[preset] };
        delete modMap.clock;
        nextLayouts[preset] = modMap;
      }
      const freshClock = createDefaultClockConfig(preset);
      return {
        ...prev,
        showClock: freshClock.visible,
        clockFormat: freshClock.format,
        clockOpacity: freshClock.opacity,
        clockByPreset: nextClocks,
        layoutsByPreset: nextLayouts,
      };
    });
  };

  // Derived Playback Bar config for active draft preset
  const draftBar: PlaybackBarConfig = useMemo(() => {
    const preset = draft.layoutPreset;
    return {
      ...createDefaultPlaybackBarConfig(preset),
      ...(draft.playbackBarByPreset?.[preset] ?? {}),
    };
  }, [draft.layoutPreset, draft.playbackBarByPreset]);

  const updateDraftBar = (partial: Partial<PlaybackBarConfig>) => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const current: PlaybackBarConfig = {
        ...createDefaultPlaybackBarConfig(preset),
        ...(prev.playbackBarByPreset?.[preset] ?? {}),
      };
      const nextBar: PlaybackBarConfig = { ...current, ...partial };

      const nextLayouts = { ...prev.layoutsByPreset };
      if (partial.widthPct !== undefined || partial.heightPx !== undefined) {
        const curControls =
          nextLayouts[preset]?.controls ??
          getModuleDefaultGeometry(preset, 'controls');
        const c = MODULE_CONSTRAINTS.controls;
        const rawW =
          partial.widthPct !== undefined ? nextBar.widthPct : curControls.wPct ?? 64;
        const rawH =
          partial.heightPx !== undefined
            ? Math.max(6.8, Math.min(13.5, (nextBar.heightPx + 14) / 8))
            : curControls.hPct ?? 8.5;
        const wPct = Number(Math.max(c.minW, Math.min(c.maxW, rawW)).toFixed(2));
        const hPct = Number(Math.max(c.minH, Math.min(c.maxH, rawH)).toFixed(2));
        nextLayouts[preset] = {
          ...(nextLayouts[preset] ?? {}),
          controls: {
            ...curControls,
            wPct,
            hPct,
          },
        };
      }

      return {
        ...prev,
        playbackBarByPreset: {
          ...prev.playbackBarByPreset,
          [preset]: nextBar,
        },
        layoutsByPreset: nextLayouts,
      };
    });
  };

  const resetDraftBar = () => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const nextBars = { ...prev.playbackBarByPreset };
      delete nextBars[preset];
      const nextLayouts = { ...prev.layoutsByPreset };
      if (nextLayouts[preset]) {
        const modMap = { ...nextLayouts[preset] };
        delete modMap.controls;
        nextLayouts[preset] = modMap;
      }
      return {
        ...prev,
        playbackBarByPreset: nextBars,
        layoutsByPreset: nextLayouts,
      };
    });
  };

  // Derived Visualizer config for active draft preset
  const draftVis: VisualizerConfig = useMemo(() => {
    const preset = draft.layoutPreset;
    return {
      ...createDefaultVisualizerConfig(preset),
      ...(draft.visualizerByPreset?.[preset] ?? draft.visualizer ?? {}),
    };
  }, [draft.layoutPreset, draft.visualizerByPreset, draft.visualizer]);

  const updateDraftVis = (partial: Partial<VisualizerConfig>) => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const current: VisualizerConfig = {
        ...createDefaultVisualizerConfig(preset),
        ...(prev.visualizerByPreset?.[preset] ?? prev.visualizer ?? {}),
      };
      const nextVis: VisualizerConfig = { ...current, ...partial };
      return {
        ...prev,
        visualizer: nextVis,
        visualizerByPreset: {
          ...prev.visualizerByPreset,
          [preset]: nextVis,
        },
        backgroundIntensity: nextVis.intensity,
      };
    });
  };

  const resetDraftVis = () => {
    setDraft((prev) => {
      const preset = prev.layoutPreset;
      const nextMap = { ...prev.visualizerByPreset };
      delete nextMap[preset];
      const freshVis = createDefaultVisualizerConfig(preset);
      return {
        ...prev,
        visualizer: freshVis,
        visualizerByPreset: nextMap,
        backgroundIntensity: freshVis.intensity,
      };
    });
  };

  // Unified Action Bar handlers
  const handleSaveChanges = async () => {
    if (saveBusy) return;
    setSaveBusy(true);
    setSaveError(null);
    try {
      const res = await commitUserSettingsNow(draft);
      if (!res.ok) {
        setSaveError(res.error || t('settings.unsavedSaveError'));
        return;
      }
      lastCommittedRef.current = draft;
      isDirtyRef.current = false;
      setConfirmResetAllSettings(false);
    } finally {
      setSaveBusy(false);
    }
  };

  const handleDiscardChanges = () => {
    draftRef.current = committedSettings;
    isDirtyRef.current = false;
    setDraft(committedSettings);
    setInspectedLayoutPreset(committedSettings.layoutPreset);
    setConfirmResetAllSettings(false);
    setConfirmResetAllLayouts(false);
    setSaveError(null);
  };

  const handleResetAllSettingsConfirmed = () => {
    forceSyncNextCommitRef.current = true;
    resetAllSettings();
    setConfirmResetAllSettings(false);
    setConfirmResetAllLayouts(false);
    setSaveError(null);
  };

  const activePresetName = presetCopy(draft.layoutPreset).name;

  const backgroundModes: {
    id: BackgroundMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'visualizer',
      title: t('bg.visualizer'),
      desc: t('bg.visualizerDesc'),
    },
    {
      id: 'static-artwork',
      title: t('bg.staticArtwork'),
      desc: t('bg.staticArtworkDesc'),
    },
    {
      id: 'video',
      title: t('bg.video'),
      desc: t('bg.videoDesc'),
    },
  ];

  const lyricStyles: {
    id: LyricStylePreset;
    group: 'kinetic' | 'classic';
    title: string;
    desc: string;
  }[] = ALL_LYRIC_STYLE_IDS.map((id) => ({
    id,
    group: (KINETIC_LYRIC_STYLE_IDS as readonly string[]).includes(id)
      ? 'kinetic'
      : 'classic',
    ...lyricStyleCopy(id),
  }));

  const kineticLyricStyles = lyricStyles.filter((s) => s.group === 'kinetic');
  const classicLyricStyles = lyricStyles.filter((s) => s.group === 'classic');

  const autoHideDelays: {
    id: Extract<VisibilityMode, 'auto-3s' | 'auto-5s' | 'auto-10s' | 'auto-15s'>;
    label: string;
  }[] = [
    { id: 'auto-3s', label: t('visibility.delay3s') },
    { id: 'auto-5s', label: t('visibility.delay5s') },
    { id: 'auto-10s', label: t('visibility.delay10s') },
    { id: 'auto-15s', label: t('visibility.delay15s') },
  ];

  const isAutoHideEnabled =
    draft.visibilityMode === 'auto-3s' ||
    draft.visibilityMode === 'auto-5s' ||
    draft.visibilityMode === 'auto-10s' ||
    draft.visibilityMode === 'auto-15s';

  const isRealAnalysis =
    currentTrack?.sourceType === 'local' &&
    audioAnalyserAvailable &&
    isPlaying;

  const visualizerReactivityLabel = isRealAnalysis
    ? t('settings.visRealAnalysisBadge')
    : isPlaying
      ? t('settings.visPlaybackSyncedBadge')
      : t('settings.visAmbientMotionBadge');

  const intensityLevelLabel = (lvl: LyricIntensityLevel | LyricSizeLevel) => {
    switch (lvl) {
      case 'small':
        return t('settings.levelSmall');
      case 'large':
        return t('settings.levelLarge');
      case 'xlarge':
        return t('settings.lyricsSizeXLarge');
      case 'custom':
        return t('settings.lyricsSizeCustom');
      case 'low':
        return t('settings.levelLow');
      case 'high':
        return t('settings.levelHigh');
      case 'medium':
      default:
        return t('settings.levelMedium');
    }
  };

  return (
    <motion.div
      initial={draft.reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-3 sm:px-8 pt-[max(100px,calc(env(safe-area-inset-top,0px)+96px))] sm:pt-[106px] xl:pt-[max(68px,8.5vh)] pb-[max(2.25rem,calc(env(safe-area-inset-bottom,0px)+1.5rem))] sm:pb-12"
    >
      <div className="max-w-4xl mx-auto vybe-glass-floating rounded-3xl p-4 sm:p-8 space-y-6 sm:space-y-7">
        {/* Header + Sticky Unified Save / Discard / Reset Action Bar + Category Tabs */}
        <div className="border-b border-white/10 pb-5 space-y-4">
          <div className="flex flex-col gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                {t('settings.title')}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                {t('settings.subtitle')}
              </p>
            </div>

            {/* Unified Action Bar */}
            <div
              data-testid="settings-unified-action-bar"
              className={`sticky top-0 z-20 rounded-2xl p-2.5 sm:px-4 sm:py-3 border backdrop-blur-xl transition-colors ${
                isDirty
                  ? 'bg-amber-500/12 border-amber-400/35 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
                  : 'bg-zinc-950/65 border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isDirty
                        ? 'bg-amber-300 animate-pulse'
                        : accountSaveStatus === 'error'
                          ? 'bg-rose-400'
                          : accountSaveStatus === 'saving'
                            ? 'bg-sky-300 animate-pulse'
                            : 'bg-emerald-400/80'
                    }`}
                  />
                  <span
                    className={`text-xs font-medium truncate ${
                      isDirty
                        ? 'text-amber-100'
                        : accountSaveStatus === 'error'
                          ? 'text-rose-200'
                          : 'text-zinc-300'
                    }`}
                  >
                    {isDirty
                      ? t('settings.unsavedBanner')
                      : accountSaveStatus === 'saving'
                        ? t('persistence.statusSaving')
                        : accountSaveStatus === 'error'
                          ? accountSaveError || t('persistence.statusError')
                          : t('settings.savedState')}
                  </span>
                  {!isDirty && accountSaveStatus === 'error' && (
                    <button
                      type="button"
                      onClick={() => void flushUserDataNow()}
                      className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-100 whitespace-nowrap"
                    >
                      {t('persistence.retrySave')}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    data-testid="settings-discard-btn"
                    onClick={handleDiscardChanges}
                    disabled={!isDirty || saveBusy}
                    className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[40px] sm:min-h-0 whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('settings.discardChanges')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="settings-save-btn"
                    onClick={() => void handleSaveChanges()}
                    disabled={!isDirty || saveBusy}
                    className="flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors shadow min-h-[40px] sm:min-h-0 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {saveBusy ? t('settings.saving') : t('settings.saveChanges')}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="settings-reset-all-btn"
                    onClick={() => setConfirmResetAllSettings((v) => !v)}
                    className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors min-h-[40px] sm:min-h-0 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('settings.resetAllButton')}</span>
                  </button>
                </div>
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="mt-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-xs text-rose-100"
                >
                  {saveError}
                </div>
              )}

              {confirmResetAllSettings && (
                <div className="mt-3 pt-3 border-t border-rose-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-rose-500/10 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rose-100">
                      {t('settings.resetAllConfirmTitle')}
                    </p>
                    <p className="text-[11px] text-rose-200/80 mt-0.5 leading-relaxed">
                      {t('settings.resetAllConfirmBody')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmResetAllSettings(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid="settings-reset-all-confirm-btn"
                      onClick={handleResetAllSettingsConfirmed}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500 hover:bg-rose-400 text-white transition-colors"
                    >
                      {t('settings.resetAllConfirmYes')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label={t('settings.title')}
            className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pb-0.5"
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
                  className={`px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-0 ${
                    selected
                      ? 'bg-white text-zinc-950 font-semibold shadow'
                      : 'vybe-glass-subtle text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {(activeTab === 'all' || activeTab === 'interface-audio') && (
          <PWAInstallSettingsSection />
        )}

        {/* Account & Privacy Quick Card */}
        {user && (activeTab === 'all' || activeTab === 'interface-audio') && (
          <section className="vybe-glass-subtle rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                user={user}
                sizeClass="w-10 h-10"
                roundedClass="rounded-xl"
                textClass="text-xs"
                className="border border-white/20"
              />
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-white truncate">
                  {user.displayName}
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  {user.email} ·{' '}
                  {spotifyStatus?.authenticated
                    ? `${t('account.menuSpotifyConnected')} (${spotifyStatus.displayName || 'Spotify'})`
                    : t('account.menuSpotifyDisconnected')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold vybe-adaptive-accent transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('account.title')}</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/12 text-zinc-200 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('auth.logOut')}</span>
              </button>
            </div>
          </section>
        )}

        {/* 0. Language Switcher (shown on All & Interface & Audio tabs) */}
        {(activeTab === 'all' || activeTab === 'interface-audio') && (
          <section className="vybe-glass-subtle rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0 text-white">
                <Globe className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-white">
                  {t('settings.languageTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {t('settings.languageSubtitle')}
                </p>
              </div>
            </div>
            <div
              role="group"
              aria-label={t('settings.languageTitle')}
              className="flex items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0 self-start sm:self-center"
            >
              {(
                [
                  { id: 'es', label: t('settings.langSpanish') },
                  { id: 'en', label: t('settings.langEnglish') },
                ] as { id: AppLanguage; label: string }[]
              ).map((langOpt) => (
                <button
                  key={langOpt.id}
                  type="button"
                  data-testid={`lang-btn-${langOpt.id}`}
                  aria-pressed={draft.language === langOpt.id}
                  onClick={() => handleImmediateLanguageChange(langOpt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    draft.language === langOpt.id
                      ? 'vybe-adaptive-selected font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {langOpt.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 1. Interface Layout Presets & Live Preview */}
        {showSection('layout') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('settings.layoutTitle')}
                </h2>
                <p className="text-xs text-zinc-400">
                  {t('settings.layoutSubtitle')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saveBusy}
                  onClick={async () => {
                    if (isDirty) {
                      if (saveBusy) return;
                      setSaveBusy(true);
                      setSaveError(null);
                      try {
                        const res = await commitUserSettingsNow(draft);
                        if (!res.ok) {
                          setSaveError(
                            res.error || t('settings.unsavedSaveError')
                          );
                          return;
                        }
                        lastCommittedRef.current = draft;
                        isDirtyRef.current = false;
                      } finally {
                        setSaveBusy(false);
                      }
                    }
                    setVisualMode('normal');
                    setHomeSurfaceMode('stage');
                    setIsEditingLayout(true);
                    navigateTo('home');
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 transition-colors"
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>{t('settings.editLayoutOnStage')}</span>
                </button>
                <button
                  type="button"
                  onClick={resetDraftCurrentLayout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('settings.resetCurrentLayout')}</span>
                </button>
                {!confirmResetAllLayouts ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAllLayouts(true)}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors"
                  >
                    {t('settings.resetAllLayouts')}
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/20 border border-rose-400/35">
                    <span className="text-[11px] text-rose-100">
                      {t('settings.resetLayoutPresetQuestion')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        resetDraftAllLayouts();
                        setConfirmResetAllLayouts(false);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-rose-500/80 text-white text-[11px] font-semibold"
                    >
                      {t('common.confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetAllLayouts(false)}
                      className="px-1.5 py-0.5 rounded-lg text-[11px] text-zinc-200"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Layout Preview Stage */}
            <InteractiveLayoutPreviewStage
              inspectedPresetId={inspectedLayoutPreset}
              activePresetId={draft.layoutPreset}
              onApply={(presetId) => selectDraftLayoutPreset(presetId)}
              onCancel={() => setInspectedLayoutPreset(draft.layoutPreset)}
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
                const active = draft.layoutPreset === preset.id;
                const inspected = inspectedLayoutPreset === preset.id;
                const copy = presetCopy(preset.id);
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
                            {copy.name}
                          </p>
                          {active ? (
                            <span className="text-[10px] font-semibold text-emerald-300 shrink-0">
                              {t('common.active')}
                            </span>
                          ) : inspected ? (
                            <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                              {t('settings.previewingBadge')}
                            </span>
                          ) : preset.recommended ? (
                            <span className="text-[10px] font-medium text-amber-300/85 shrink-0">
                              {t('common.recommended')}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-zinc-300/85 mt-0.5">
                          {copy.tagline}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                          {copy.subtitle}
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
                        <span>{t('common.preview')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectDraftLayoutPreset(preset.id)}
                        disabled={active}
                        className={`flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-200 cursor-default'
                            : 'bg-white text-zinc-950 hover:bg-zinc-200'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span>
                          {active ? t('common.applied') : t('common.apply')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Saved Custom Layouts (Permanent Named Presets in Cloud Account) */}
            <div className="vybe-glass-subtle rounded-2xl p-4 space-y-3.5 border border-white/10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl vybe-adaptive-subtle border flex items-center justify-center shrink-0">
                    <BookmarkPlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-white">
                      {t('layout.saveCustomTitle')}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      {t('layout.saveCustomSubtitle')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newCustomLayoutName}
                  onChange={(e) => setNewCustomLayoutName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newCustomLayoutName.trim()) {
                      e.preventDefault();
                      void (async () => {
                        setCustomLayoutBusyId('new');
                        setCustomLayoutFeedback(null);
                        forceSyncNextCommitRef.current = true;
                        try {
                          const res = await saveCustomLayout(
                            newCustomLayoutName,
                            { sourceSettings: draft }
                          );
                          if (!res.ok) {
                            forceSyncNextCommitRef.current = false;
                            setCustomLayoutFeedback({
                              ok: false,
                              text: res.error || t('settings.unsavedSaveError'),
                            });
                            return;
                          }
                          setNewCustomLayoutName('');
                          setCustomLayoutFeedback({
                            ok: true,
                            text: t('layout.customSavedNotice', {
                              name:
                                res.layout?.name || newCustomLayoutName.trim(),
                            }),
                          });
                        } finally {
                          setCustomLayoutBusyId(null);
                        }
                      })();
                    }
                  }}
                  maxLength={80}
                  placeholder={t('layout.customNamePlaceholder')}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-white/40"
                />
                <button
                  type="button"
                  disabled={
                    customLayoutBusyId !== null || !newCustomLayoutName.trim()
                  }
                  onClick={async () => {
                    setCustomLayoutBusyId('new');
                    setCustomLayoutFeedback(null);
                    forceSyncNextCommitRef.current = true;
                    try {
                      const res = await saveCustomLayout(newCustomLayoutName, {
                        sourceSettings: draft,
                      });
                      if (!res.ok) {
                        forceSyncNextCommitRef.current = false;
                        setCustomLayoutFeedback({
                          ok: false,
                          text: res.error || t('settings.unsavedSaveError'),
                        });
                        return;
                      }
                      setNewCustomLayoutName('');
                      setCustomLayoutFeedback({
                        ok: true,
                        text: t('layout.customSavedNotice', {
                          name: res.layout?.name || newCustomLayoutName.trim(),
                        }),
                      });
                    } finally {
                      setCustomLayoutBusyId(null);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-45 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {customLayoutBusyId === 'new'
                      ? t('persistence.statusSaving')
                      : t('layout.saveAsCustom')}
                  </span>
                </button>
              </div>

              {customLayoutFeedback && (
                <div
                  role={customLayoutFeedback.ok ? 'status' : 'alert'}
                  className={`rounded-xl px-3 py-2 text-xs border ${
                    customLayoutFeedback.ok
                      ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-100'
                      : 'bg-rose-500/15 border-rose-400/30 text-rose-100'
                  }`}
                >
                  {customLayoutFeedback.text}
                </div>
              )}

              {customLayouts.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  {t('layout.noCustomLayouts')}
                </p>
              ) : (
                <div className="space-y-2">
                  {customLayouts.map((item) => {
                    const isCustomActive = activeCustomLayoutId === item.id;
                    const isBusy = customLayoutBusyId === item.id;
                    const isRenaming = editingCustomId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          isCustomActive
                            ? 'bg-white/12 border-emerald-400/40'
                            : 'bg-white/[0.04] border-white/10'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingCustomName}
                                onChange={(e) =>
                                  setEditingCustomName(e.target.value)
                                }
                                maxLength={80}
                                className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg bg-black/45 border border-white/25 text-xs text-white focus:outline-none focus:border-white/50"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !editingCustomName.trim()}
                                onClick={async () => {
                                  setCustomLayoutBusyId(item.id);
                                  setCustomLayoutFeedback(null);
                                  forceSyncNextCommitRef.current = true;
                                  try {
                                    const res = await renameCustomLayout(
                                      item.id,
                                      editingCustomName
                                    );
                                    if (!res.ok) {
                                      forceSyncNextCommitRef.current = false;
                                      setCustomLayoutFeedback({
                                        ok: false,
                                        text:
                                          res.error ||
                                          t('settings.unsavedSaveError'),
                                      });
                                      return;
                                    }
                                    setEditingCustomId(null);
                                    setCustomLayoutFeedback({
                                      ok: true,
                                      text: t('layout.customRenamedNotice'),
                                    });
                                  } finally {
                                    setCustomLayoutBusyId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-zinc-950"
                              >
                                {t('common.save')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCustomId(null)}
                                className="px-2 py-1 rounded-lg text-[11px] text-zinc-300 hover:bg-white/10"
                              >
                                {t('common.cancel')}
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                {item.name}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-zinc-300">
                                {t('layout.customBaseLabel', {
                                  preset: presetCopy(item.basePreset).name,
                                })}
                              </span>
                              {isCustomActive && (
                                <span className="text-[10px] font-semibold text-emerald-300">
                                  {t('common.active')}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {!isRenaming && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setCustomLayoutBusyId(item.id);
                                setCustomLayoutFeedback(null);
                                forceSyncNextCommitRef.current = true;
                                try {
                                  const res = await applyCustomLayout(item.id);
                                  if (!res.ok) {
                                    forceSyncNextCommitRef.current = false;
                                    setCustomLayoutFeedback({
                                      ok: false,
                                      text:
                                        res.error ||
                                        t('settings.unsavedSaveError'),
                                    });
                                    return;
                                  }
                                  setCustomLayoutFeedback({
                                    ok: true,
                                    text: t('layout.customAppliedNotice', {
                                      name: item.name,
                                    }),
                                  });
                                } finally {
                                  setCustomLayoutBusyId(null);
                                }
                              }}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              <span>{t('common.apply')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setCustomLayoutBusyId(item.id);
                                setCustomLayoutFeedback(null);
                                forceSyncNextCommitRef.current = true;
                                try {
                                  const res = await saveCustomLayout(
                                    item.name,
                                    {
                                      overwriteId: item.id,
                                      sourceSettings: draft,
                                    }
                                  );
                                  if (!res.ok) {
                                    forceSyncNextCommitRef.current = false;
                                    setCustomLayoutFeedback({
                                      ok: false,
                                      text:
                                        res.error ||
                                        t('settings.unsavedSaveError'),
                                    });
                                    return;
                                  }
                                  setCustomLayoutFeedback({
                                    ok: true,
                                    text: t('layout.customSavedNotice', {
                                      name: item.name,
                                    }),
                                  });
                                } finally {
                                  setCustomLayoutBusyId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white/[0.07] hover:bg-white/15 text-zinc-200 disabled:opacity-50"
                            >
                              {t('layout.updateCustom')}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingCustomId(item.id);
                                setEditingCustomName(item.name);
                              }}
                              title={t('layout.renameCustom')}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white disabled:opacity-50"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setCustomLayoutBusyId(item.id);
                                setCustomLayoutFeedback(null);
                                forceSyncNextCommitRef.current = true;
                                try {
                                  const res = await deleteCustomLayout(item.id);
                                  if (!res.ok) {
                                    forceSyncNextCommitRef.current = false;
                                    setCustomLayoutFeedback({
                                      ok: false,
                                      text:
                                        res.error ||
                                        t('settings.unsavedSaveError'),
                                    });
                                    return;
                                  }
                                  setCustomLayoutFeedback({
                                    ok: true,
                                    text: t('layout.customDeletedNotice'),
                                  });
                                } finally {
                                  setCustomLayoutBusyId(null);
                                }
                              }}
                              title={t('layout.deleteCustom')}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-200 disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {(draft.layoutPreset === 'orbit-player' ||
              inspectedLayoutPreset === 'orbit-player') && (
              <div className="vybe-glass-subtle rounded-2xl p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    {t('settings.orbitProgressRingTitle')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.orbitProgressRingDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.orbitProgressRing}
                  onClick={() =>
                    updateDraft({
                      orbitProgressRing: !draft.orbitProgressRing,
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    draft.orbitProgressRing ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      draft.orbitProgressRing ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Personalized 3D Album Carousel Settings */}
            <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    {t('settings.carouselMode')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.carouselModeDesc')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                  {(
                    [
                      {
                        id: 'personalized',
                        label: t('settings.carouselModePersonalized'),
                      },
                      {
                        id: 'library',
                        label: t('settings.carouselModeLibrary'),
                      },
                      {
                        id: 'discover',
                        label: t('settings.carouselModeDiscover'),
                      },
                      {
                        id: 'random',
                        label: t('settings.carouselModeRandom'),
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateDraft({ carouselMode: opt.id })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        draft.carouselMode === opt.id
                          ? 'bg-white/20 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    {t('settings.carouselAutoRotate')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.carouselAutoRotateDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.carouselAutoRotate}
                  onClick={() =>
                    updateDraft({
                      carouselAutoRotate: !draft.carouselAutoRotate,
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    draft.carouselAutoRotate ? 'bg-white/80' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      draft.carouselAutoRotate
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 2. Playback Bar Customization */}
        {showSection('playback-bar') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('settings.playbackBarTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('settings.playbackBarSubtitle', {
                    preset: activePresetName,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={resetDraftBar}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('settings.restoreBarDefaults')}</span>
              </button>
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
                {t('settings.liveBarPreview')} · {Math.round(draftBar.widthPct)}%
                {' × '}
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
                const copy = barPresetCopy(barOpt.id);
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
                      {copy.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      {copy.desc}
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
                    <span>{t('settings.barWidth')}</span>
                    <span className="font-mono-tabular">
                      {draftBar.widthPct}%
                    </span>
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
                    <span>{t('settings.barHeight')}</span>
                    <span className="font-mono-tabular">
                      {draftBar.heightPx}px
                    </span>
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
                    <span>{t('settings.barCornerRadius')}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular">
                        {draftBar.cornerRadius >= 100
                          ? t('settings.barPill')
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
                        {t('settings.barPill')}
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
                    <span>{t('settings.barTransparency')}</span>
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
                    <span>{t('settings.barGlass')}</span>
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
                    <span>{t('settings.barShadow')}</span>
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
                    <span>{t('settings.barGlow')}</span>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barSpacing')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        {
                          id: 'compact',
                          label: t('settings.barSpacingCompact'),
                        },
                        {
                          id: 'balanced',
                          label: t('settings.barSpacingBalanced'),
                        },
                        {
                          id: 'spacious',
                          label: t('settings.barSpacingSpacious'),
                        },
                      ] as { id: PlaybackBarSpacing; label: string }[]
                    ).map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => updateDraftBar({ spacing: sp.id })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.spacing === sp.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barArtwork')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'sm', label: t('settings.barSizeSm') },
                        { id: 'md', label: t('settings.barSizeMd') },
                        { id: 'lg', label: t('settings.barSizeLg') },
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

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barInfoAlign')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'left', label: t('settings.barAlignLeft') },
                        { id: 'center', label: t('settings.barAlignCenter') },
                      ] as { id: PlaybackBarInfoAlign; label: string }[]
                    ).map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => updateDraftBar({ infoAlign: al.id })}
                        className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.infoAlign === al.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {al.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barTypography')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'modern', label: t('settings.barTypoModern') },
                        {
                          id: 'editorial',
                          label: t('settings.barTypoEditorial'),
                        },
                        { id: 'mono', label: t('settings.barTypoMono') },
                      ] as { id: PlaybackBarTypography; label: string }[]
                    ).map((typ) => (
                      <button
                        key={typ.id}
                        type="button"
                        onClick={() => updateDraftBar({ typography: typ.id })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.typography === typ.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {typ.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barDensity')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        {
                          id: 'compact',
                          label: t('settings.barDensityCompact'),
                        },
                        {
                          id: 'expanded',
                          label: t('settings.barDensityExpanded'),
                        },
                      ] as { id: PlaybackBarDensity; label: string }[]
                    ).map((den) => (
                      <button
                        key={den.id}
                        type="button"
                        onClick={() => updateDraftBar({ density: den.id })}
                        className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.density === den.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {den.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">
                    {t('settings.barButtonStyle')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'soft', label: t('settings.barButtonSoft') },
                        {
                          id: 'outlined',
                          label: t('settings.barButtonOutlined'),
                        },
                        { id: 'solid', label: t('settings.barButtonSolid') },
                      ] as { id: PlaybackBarButtonStyle; label: string }[]
                    ).map((bs) => (
                      <button
                        key={bs.id}
                        type="button"
                        onClick={() => updateDraftBar({ buttonStyle: bs.id })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          draftBar.buttonStyle === bs.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {bs.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Progress Style & Accent Source */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-white mr-1">
                    {t('settings.barProgressStyle')}
                  </span>
                  {(
                    [
                      { id: 'line', label: t('settings.barProgressLine') },
                      { id: 'glow', label: t('settings.barProgressGlow') },
                      {
                        id: 'segmented',
                        label: t('settings.barProgressSegmented'),
                      },
                      {
                        id: 'integrated',
                        label: t('settings.barProgressIntegrated'),
                      },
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
                    {t('settings.barAccentColor')}
                  </span>
                  {(
                    [
                      { id: 'song', label: t('settings.accentSongTheme') },
                      { id: 'artwork', label: t('settings.accentArtwork') },
                      { id: 'custom', label: t('settings.accentCustom') },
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
                      aria-label={t('settings.barAccentColor')}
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

        {/* 2b. Visualizer Environment */}
        {showSection('visualizer') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('settings.visTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('settings.visSubtitle', { preset: activePresetName })}
                </p>
              </div>
              <button
                type="button"
                onClick={resetDraftVis}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('settings.restoreVisDefaults')}</span>
              </button>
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
                        ? t('settings.visCenteredFrame')
                        : t('settings.visFullscreenCanvas')}
                    </p>
                    <p className="text-[11px] text-zinc-300 mt-0.5">
                      {visualizerReactivityLabel} ·{' '}
                      {t('settings.visProfileWord', {
                        profile:
                          draftVis.performanceProfile === 'performance'
                            ? t('settings.visProfilePerformance')
                            : draftVis.performanceProfile === 'quality'
                              ? t('settings.visProfileQuality')
                              : t('settings.visProfileBalanced'),
                      })}
                    </p>
                  </div>
                ) : (
                  <div className="vybe-glass-subtle px-4 py-2.5 rounded-xl border border-white/15 text-xs text-zinc-300">
                    {t('settings.visDisabledNotice')}
                  </div>
                )}
              </div>
              <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/50 text-zinc-200 border border-white/10 backdrop-blur-md">
                {t('settings.visPreviewBadge')}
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
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.visEnable')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.visEnableDesc')}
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

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.visPresentation')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.visPresentationDesc')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        {
                          id: 'fullscreen',
                          label: t('settings.visPresentationFullscreen'),
                        },
                        {
                          id: 'centered',
                          label: t('settings.visPresentationCentered'),
                        },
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

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.visProfile')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.visProfileDesc')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        {
                          id: 'performance',
                          label: t('settings.visProfilePerformance'),
                        },
                        {
                          id: 'balanced',
                          label: t('settings.visProfileBalanced'),
                        },
                        {
                          id: 'quality',
                          label: t('settings.visProfileQuality'),
                        },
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

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.visReducedMotion')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.visReducedMotionDesc')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10 shrink-0">
                    {(
                      [
                        { id: 'system', label: t('settings.visMotionSystem') },
                        { id: 'always', label: t('settings.visMotionAlways') },
                        { id: 'off', label: t('settings.visMotionFull') },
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

              {/* Centered Frame Tuning */}
              {draftVis.presentation === 'centered' && (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white/[0.02]">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>{t('settings.visCenteredSize')}</span>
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
                      <span>{t('settings.visCenteredRadius')}</span>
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
                        {t('settings.visGlassFrame')}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {t('settings.visGlassFrameDesc')}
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
                    <span>{t('settings.visIntensity')}</span>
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
                    <span>{t('settings.visSpeed')}</span>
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
                    <span>{t('settings.visParticles')}</span>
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
                    <span>{t('settings.visSmoothness')}</span>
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
                    <span>{t('settings.visGlow')}</span>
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
                    <span>{t('settings.visBlur')}</span>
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
                      {t('settings.visColorAdapt')}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {t('settings.visColorAdaptDesc')}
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
              </div>
            </div>
          </section>
        )}

        {/* 3. Background Mode & Canvas + Lyrics Background Switch */}
        {showSection('background') && (
          <section className="space-y-5">
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold text-white">
                {t('canvasBg.title')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="settings-canvas-bg-spotify"
                  onClick={() =>
                    updateDraft({ canvasBackgroundMode: 'spotify-canvas' })
                  }
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    (draft.canvasBackgroundMode ?? 'spotify-canvas') ===
                    'spotify-canvas'
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Film className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>{t('canvasBg.spotifyCanvas')}</span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    {t('canvasBg.spotifyCanvasDesc')}
                  </p>
                </button>
                <button
                  type="button"
                  data-testid="settings-canvas-bg-reactive"
                  onClick={() =>
                    updateDraft({ canvasBackgroundMode: 'reactive' })
                  }
                  className={`p-4 rounded-2xl text-left transition-all border ${
                    draft.canvasBackgroundMode === 'reactive'
                      ? 'bg-white/15 border-white/30'
                      : 'vybe-glass-subtle border-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>{t('canvasBg.reactive')}</span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    {t('canvasBg.reactiveDesc')}
                  </p>
                </button>
              </div>

              {/* Optional Canvas Controls Auto-Hide */}
              <div className="vybe-glass-subtle rounded-2xl p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    {t('canvasBg.autoHideLabel')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('canvasBg.autoHideDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.canvasControlsAutoHide ?? true}
                  onClick={() =>
                    updateDraft({
                      canvasControlsAutoHide: !(draft.canvasControlsAutoHide ?? true),
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    (draft.canvasControlsAutoHide ?? true)
                      ? 'bg-white/80'
                      : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      (draft.canvasControlsAutoHide ?? true)
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold text-white">
                {t('settings.backgroundTitle')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {backgroundModes.map((mode) => {
                  const active = draft.backgroundMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updateDraft({ backgroundMode: mode.id })}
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
                {t('settings.backgroundArchNote')}
              </p>
            </div>

            {/* VYBE Cinema Customization */}
            <div className="vybe-glass-subtle rounded-2xl p-4 sm:p-5 space-y-4 border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    {t('cinema.title')}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {t('cinema.subtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVisualMode('cinema')}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl vybe-adaptive-accent text-xs font-semibold transition-colors"
                >
                  {t('nav.cinema')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(['canvas', 'ambient', 'lyrics'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => updateDraft({ cinemaSubMode: sub })}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                      (draft.cinemaSubMode ?? 'canvas') === sub
                        ? 'bg-white/15 border-white/30 text-white'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.09]'
                    }`}
                  >
                    {sub === 'canvas'
                      ? t('cinema.modeCanvas')
                      : sub === 'ambient'
                        ? t('cinema.modeAmbient')
                        : t('cinema.modeLyrics')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>{t('cinema.intensity')}</span>
                    <span className="font-mono-tabular">
                      {draft.cinemaEffectIntensity ?? 78}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    value={draft.cinemaEffectIntensity ?? 78}
                    onChange={(e) =>
                      updateDraft({
                        cinemaEffectIntensity: Number(e.target.value),
                      })
                    }
                    style={{ accentColor: 'var(--vybe-accent-text)' }}
                    className="w-full"
                  />
                </label>

                <label className="space-y-1 text-xs text-zinc-300">
                  <div className="flex justify-between">
                    <span>{t('cinema.bgDim')}</span>
                    <span className="font-mono-tabular">
                      {draft.cinemaBgDim ?? 38}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={draft.cinemaBgDim ?? 38}
                    onChange={(e) =>
                      updateDraft({ cinemaBgDim: Number(e.target.value) })
                    }
                    style={{ accentColor: 'var(--vybe-accent-text)' }}
                    className="w-full"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/10">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    {t('cinema.autoHideDesktop')}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {t('cinema.autoHideDesktopDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.cinemaAutoHideDesktop ?? true}
                  onClick={() =>
                    updateDraft({
                      cinemaAutoHideDesktop: !(draft.cinemaAutoHideDesktop ?? true),
                    })
                  }
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    (draft.cinemaAutoHideDesktop ?? true)
                      ? 'bg-white/80'
                      : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                      (draft.cinemaAutoHideDesktop ?? true)
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 4. Lyrics Appearance */}
        {showSection('lyrics') && (() => {
          const activeStyleId = draft.lyricsStyle;
          const activeStyleMeta = getLyricStyleMeta(activeStyleId);
          const activeStyleCfg = resolveLyricStyleConfig(activeStyleId, draft);
          const hasStyleOverrides = Boolean(
            draft.lyricStyleConfigs?.[activeStyleId] &&
              Object.keys(draft.lyricStyleConfigs[activeStyleId] || {}).length > 0
          );
          const relevantSet = new Set(activeStyleMeta.relevantControls);

          const updateActiveStyleCfg = (
            patch: Partial<LyricStyleCustomization>
          ) => {
            updateDraft({
              lyricStyleConfigs: {
                ...(draft.lyricStyleConfigs || {}),
                [activeStyleId]: {
                  ...(draft.lyricStyleConfigs?.[activeStyleId] || {}),
                  ...patch,
                },
              },
            });
          };

          const resetActiveStyleCfg = () => {
            const nextMap = { ...(draft.lyricStyleConfigs || {}) };
            delete nextMap[activeStyleId];
            updateDraft({ lyricStyleConfigs: nextMap });
          };

          const renderStyleCard = (preset: (typeof lyricStyles)[number]) => {
            const active = draft.lyricsStyle === preset.id;
            const cardCfg = resolveLyricStyleConfig(preset.id, draft);
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`lyric-style-card-${preset.id}`}
                onClick={() => updateDraft({ lyricsStyle: preset.id })}
                className={`p-3 rounded-2xl text-left transition-all border flex flex-col gap-2.5 min-h-[44px] ${
                  active
                    ? 'bg-white/15 border-white/40 shadow-lg'
                    : 'vybe-glass-subtle border-white/8 hover:bg-white/10'
                }`}
              >
                <LyricStyleAnimatedPreview
                  styleId={preset.id}
                  compact
                  configOverride={cardCfg}
                />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white">
                      {preset.title}
                    </p>
                    {active && (
                      <span className="text-[10px] font-semibold text-emerald-300 shrink-0">
                        {t('common.active')}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                    {preset.desc}
                  </p>
                </div>
              </button>
            );
          };

          return (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">
                {t('settings.lyricsTitle')}
              </h2>
              <span className="text-[11px] text-zinc-400">
                {t('settings.lyricsNote')}
              </span>
            </div>

            {/* Group 1: Next-Gen Kinetic Typography (12) */}
            <div className="space-y-2.5">
              <p className="text-[11px] uppercase tracking-[0.16em] text-zinc-400 font-semibold">
                {t('settings.lyricsGroupKinetic')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {kineticLyricStyles.map(renderStyleCard)}
              </div>
            </div>

            {/* Group 2: Classic Spatial Styles (6 preserved) */}
            <div className="space-y-2.5 pt-1">
              <p className="text-[11px] uppercase tracking-[0.16em] text-zinc-400 font-semibold">
                {t('settings.lyricsGroupClassic')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {classicLyricStyles.map(renderStyleCard)}
              </div>
            </div>

            {/* Live Selected Lyrics Style Preview */}
            <div className="rounded-2xl border border-white/12 p-4 space-y-3 bg-white/[0.03]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-widest text-zinc-400">
                  {t('settings.lyricsPreviewLabel')} ·{' '}
                  <span className="text-white font-semibold">
                    {lyricStyles.find((s) => s.id === draft.lyricsStyle)
                      ?.title || draft.lyricsStyle}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  {hasStyleOverrides && (
                    <button
                      type="button"
                      data-testid="reset-active-lyric-style"
                      onClick={resetActiveStyleCfg}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[36px] rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/15 text-[11px] font-medium text-zinc-200 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t('settings.lyricsResetStyle')}</span>
                    </button>
                  )}
                </div>
              </div>
              <LyricStyleAnimatedPreview
                styleId={draft.lyricsStyle}
                configOverride={activeStyleCfg}
              />
            </div>

            {/* Context-Aware Per-Style Typography & Motion Tuning */}
            <div
              data-testid="lyric-style-advanced-controls"
              className="vybe-glass-subtle rounded-2xl border border-white/10 divide-y divide-white/10"
            >
              <div className="p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    {t('settings.lyricsAdvancedTitle')}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {t('settings.lyricsAdvancedDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetActiveStyleCfg}
                  disabled={!hasStyleOverrides}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/12 disabled:opacity-40 disabled:pointer-events-none border border-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('settings.lyricsResetStyle')}</span>
                </button>
              </div>

              {/* Font Family Selector */}
              {relevantSet.has('fontFamily') && (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label
                    htmlFor="lyric-font-family-select"
                    className="text-sm font-medium text-white"
                  >
                    {t('settings.lyricCfg.fontFamily')}
                  </label>
                  <select
                    id="lyric-font-family-select"
                    value={activeStyleCfg.fontFamily}
                    onChange={(e) =>
                      updateActiveStyleCfg({
                        fontFamily: e.target.value as LyricFontFamilyId,
                      })
                    }
                    style={{
                      fontFamily: getLyricFontCssFamily(
                        activeStyleCfg.fontFamily,
                        activeStyleId
                      ),
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-zinc-900/90 border border-white/15 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/30 w-full sm:w-64"
                  >
                    {LYRIC_FONT_CATALOG.map((fontDef) => (
                      <option
                        key={fontDef.id}
                        value={fontDef.id}
                        className="bg-zinc-900 text-white"
                      >
                        {t(fontDef.labelKey as TranslationKey)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Font Weight */}
              {relevantSet.has('fontWeight') && (
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    {t('settings.lyricCfg.fontWeight')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {([300, 400, 500, 600, 700, 800] as const).map((w) => {
                      const snapped = getActiveFontSupportsWeight(
                        activeStyleCfg.fontFamily,
                        activeStyleId,
                        activeStyleCfg.fontWeight
                      );
                      const isActive = snapped === w;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() =>
                            updateActiveStyleCfg({ fontWeight: w })
                          }
                          className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'vybe-adaptive-selected'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {w}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Style Font Size Scale */}
              {relevantSet.has('fontSizeScale') && (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    {t('settings.lyricCfg.fontSizeScale')}
                  </span>
                  <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[240px]">
                    <input
                      type="range"
                      min={70}
                      max={170}
                      step={2}
                      value={activeStyleCfg.fontSizeScale}
                      onChange={(e) =>
                        updateActiveStyleCfg({
                          fontSizeScale: Number(e.target.value),
                        })
                      }
                      aria-label={t('settings.lyricCfg.fontSizeScale')}
                      style={{ accentColor: 'var(--vybe-accent-text)' }}
                      className="flex-1"
                    />
                    <span className="text-xs font-mono-tabular text-white w-12 text-right">
                      {activeStyleCfg.fontSizeScale}%
                    </span>
                  </div>
                </div>
              )}

              {/* Animation Speed & Motion Intensity */}
              {(relevantSet.has('animationSpeed') ||
                relevantSet.has('animationIntensity')) && (
                <div className="p-4 space-y-4">
                  {relevantSet.has('animationSpeed') && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.animationSpeed')}
                      </span>
                      <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[240px]">
                        <input
                          type="range"
                          min={0.5}
                          max={1.8}
                          step={0.05}
                          value={activeStyleCfg.animationSpeed}
                          onChange={(e) =>
                            updateActiveStyleCfg({
                              animationSpeed: Number(e.target.value),
                            })
                          }
                          aria-label={t('settings.lyricCfg.animationSpeed')}
                          style={{ accentColor: 'var(--vybe-accent-text)' }}
                          className="flex-1"
                        />
                        <span className="text-xs font-mono-tabular text-white w-12 text-right">
                          {activeStyleCfg.animationSpeed.toFixed(2)}x
                        </span>
                      </div>
                    </div>
                  )}

                  {relevantSet.has('animationIntensity') && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.animationIntensity')}
                      </span>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(['low', 'medium', 'high'] as LyricIntensityLevel[]).map(
                          (lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() =>
                                updateActiveStyleCfg({
                                  animationIntensity: lvl,
                                })
                              }
                              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                activeStyleCfg.animationIntensity === lvl
                                  ? 'vybe-adaptive-selected'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {intensityLevelLabel(lvl)}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Text Alignment & Vertical Stage Position */}
              {(relevantSet.has('textAlign') ||
                relevantSet.has('textPosition')) && (
                <div className="p-4 space-y-4">
                  {relevantSet.has('textAlign') && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.textAlign')}
                      </span>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            { id: 'left', label: t('settings.lyricCfg.alignLeft') },
                            { id: 'center', label: t('settings.lyricCfg.alignCenter') },
                            { id: 'right', label: t('settings.lyricCfg.alignRight') },
                            ...(activeStyleMeta.supportsAsymmetricAlign
                              ? [
                                  {
                                    id: 'asymmetric' as const,
                                    label: t('settings.lyricCfg.alignAsymmetric'),
                                  },
                                ]
                              : []),
                          ] as { id: LyricTextAlign; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateActiveStyleCfg({ textAlign: opt.id })
                            }
                            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              activeStyleCfg.textAlign === opt.id
                                ? 'vybe-adaptive-selected'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {relevantSet.has('textPosition') && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.textPosition')}
                      </span>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            { id: 'upper', label: t('settings.lyricCfg.posUpper') },
                            { id: 'center', label: t('settings.lyricCfg.posCenter') },
                            { id: 'lower', label: t('settings.lyricCfg.posLower') },
                          ] as { id: LyricTextPosition; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateActiveStyleCfg({ textPosition: opt.id })
                            }
                            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              activeStyleCfg.textPosition === opt.id
                                ? 'vybe-adaptive-selected'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Perspective Depth, Glow, Blur, Chromatic Split, Typewriter Jitter */}
              {(relevantSet.has('perspectiveDepth') ||
                relevantSet.has('glowIntensity') ||
                relevantSet.has('blurIntensity') ||
                relevantSet.has('chromaticSplit') ||
                relevantSet.has('typewriterJitter')) && (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {relevantSet.has('perspectiveDepth') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.perspectiveDepth')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.perspectiveDepth}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeStyleCfg.perspectiveDepth}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            perspectiveDepth: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.perspectiveDepth')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {relevantSet.has('glowIntensity') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.glowIntensity')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.glowIntensity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeStyleCfg.glowIntensity}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            glowIntensity: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.glowIntensity')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {relevantSet.has('blurIntensity') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.blurIntensity')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.blurIntensity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeStyleCfg.blurIntensity}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            blurIntensity: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.blurIntensity')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {relevantSet.has('chromaticSplit') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.chromaticSplit')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.chromaticSplit ?? 60}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeStyleCfg.chromaticSplit ?? 60}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            chromaticSplit: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.chromaticSplit')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {relevantSet.has('typewriterJitter') && (
                    <div className="flex items-center justify-between gap-3 sm:col-span-2">
                      <span className="text-xs font-medium text-white">
                        {t('settings.lyricCfg.typewriterJitter')}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(activeStyleCfg.typewriterJitter)}
                        onClick={() =>
                          updateActiveStyleCfg({
                            typewriterJitter: !activeStyleCfg.typewriterJitter,
                          })
                        }
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          activeStyleCfg.typewriterJitter
                            ? 'bg-emerald-400/90'
                            : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                            activeStyleCfg.typewriterJitter
                              ? 'translate-x-5'
                              : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Letter Spacing & Line Spacing */}
              {(relevantSet.has('letterSpacing') ||
                relevantSet.has('lineSpacing')) && (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {relevantSet.has('letterSpacing') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.letterSpacing')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.letterSpacing.toFixed(2)}em
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.05}
                        max={0.18}
                        step={0.01}
                        value={activeStyleCfg.letterSpacing}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            letterSpacing: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.letterSpacing')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {relevantSet.has('lineSpacing') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {t('settings.lyricCfg.lineSpacing')}
                        </span>
                        <span className="font-mono-tabular text-zinc-300">
                          {activeStyleCfg.lineSpacing.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.95}
                        max={1.65}
                        step={0.03}
                        value={activeStyleCfg.lineSpacing}
                        onChange={(e) =>
                          updateActiveStyleCfg({
                            lineSpacing: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricCfg.lineSpacing')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="w-full"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Color Mode & Contrast Treatment */}
              {(relevantSet.has('colorMode') ||
                relevantSet.has('contrastTreatment')) && (
                <div className="p-4 space-y-4">
                  {relevantSet.has('colorMode') && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.colorMode')}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                          {(
                            [
                              {
                                id: 'adaptive',
                                label: t('settings.lyricCfg.colorAdaptive'),
                              },
                              {
                                id: 'white',
                                label: t('settings.lyricCfg.colorWhite'),
                              },
                              {
                                id: 'custom',
                                label: t('settings.lyricCfg.colorCustom'),
                              },
                            ] as { id: LyricColorMode; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateActiveStyleCfg({ colorMode: opt.id })
                              }
                              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                activeStyleCfg.colorMode === opt.id
                                  ? 'vybe-adaptive-selected'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {activeStyleCfg.colorMode === 'custom' && (
                          <label className="inline-flex items-center gap-2 px-2.5 py-1 min-h-[38px] rounded-xl bg-white/[0.06] border border-white/15 cursor-pointer">
                            <input
                              type="color"
                              value={activeStyleCfg.customColor}
                              onChange={(e) =>
                                updateActiveStyleCfg({
                                  customColor: e.target.value,
                                })
                              }
                              aria-label={t('settings.lyricCfg.customColorHex')}
                              className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                            />
                            <span className="text-xs font-mono-tabular text-zinc-200">
                              {activeStyleCfg.customColor}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>
                  )}

                  {relevantSet.has('contrastTreatment') && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-medium text-white">
                        {t('settings.lyricCfg.contrastTreatment')}
                      </span>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            {
                              id: 'none',
                              label: t('settings.lyricCfg.contrastNone'),
                            },
                            {
                              id: 'shadow',
                              label: t('settings.lyricCfg.contrastShadow'),
                            },
                            {
                              id: 'scrim',
                              label: t('settings.lyricCfg.contrastScrim'),
                            },
                          ] as { id: LyricContrastTreatment; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateActiveStyleCfg({
                                contrastTreatment: opt.id,
                              })
                            }
                            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              activeStyleCfg.contrastTreatment === opt.id
                                ? 'vybe-adaptive-selected'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
              {/* Font Size + Custom Scale + Live Typography Preview */}
              <div className="p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-white">
                      {t('settings.lyricsFontSize')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.lyricsFontSizeDesc')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      ['small', 'medium', 'large', 'xlarge', 'custom'] as LyricSizeLevel[]
                    ).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateDraft({ lyricsFontSize: sz })}
                        className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          draft.lyricsFontSize === sz
                            ? 'vybe-adaptive-selected'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {intensityLevelLabel(sz)}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.lyricsFontSize === 'custom' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white/[0.04] border border-white/15 p-3">
                    <span className="text-xs font-medium vybe-adaptive-text">
                      {t('settings.lyricsCustomScale')}
                    </span>
                    <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[240px]">
                      <input
                        type="range"
                        min={75}
                        max={160}
                        step={1}
                        value={draft.lyricsCustomScale ?? 100}
                        onChange={(e) =>
                          updateDraft({
                            lyricsCustomScale: Number(e.target.value),
                          })
                        }
                        aria-label={t('settings.lyricsCustomScale')}
                        style={{ accentColor: 'var(--vybe-accent-text)' }}
                        className="flex-1"
                      />
                      <span className="text-xs font-mono-tabular text-white w-12 text-right">
                        {draft.lyricsCustomScale ?? 100}%
                      </span>
                    </div>
                  </div>
                )}

                {(() => {
                  const previewScale =
                    draft.lyricsFontSize === 'small'
                      ? 0.85
                      : draft.lyricsFontSize === 'large'
                        ? 1.18
                        : draft.lyricsFontSize === 'xlarge'
                          ? 1.34
                          : draft.lyricsFontSize === 'custom'
                            ? Math.max(
                                0.75,
                                Math.min(1.6, (draft.lyricsCustomScale ?? 100) / 100)
                              )
                            : 1;
                  const previewInactiveOpacity = Math.max(
                    0.15,
                    Math.min(0.75, draft.lyricsInactiveOpacity / 100)
                  );
                  const previewActivePx = Math.round(21 * previewScale);
                  const previewInactivePx = Math.round(16 * previewScale);
                  const singleLineOnlyPreview = isSingleLineOnlyLyricStyle(
                    draft.lyricsStyle
                  );
                  return (
                    <div
                      data-testid="lyrics-size-live-preview"
                      className="rounded-2xl border border-white/10 bg-zinc-950/75 px-4 py-4 space-y-1.5 text-center overflow-hidden"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 50%, rgba(var(--vybe-accent-primary-rgb), 0.16) 0%, rgba(10, 12, 18, 0.88) 75%)',
                      }}
                    >
                      <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-400 mb-2">
                        {t('settings.lyricsLivePreview')} · {Math.round(previewScale * 100)}%
                      </p>
                      {!singleLineOnlyPreview && (
                        <p
                          style={{
                            fontSize: `${previewInactivePx}px`,
                            opacity: previewInactiveOpacity,
                          }}
                          className="font-display font-medium text-zinc-200 leading-snug transition-all duration-150"
                        >
                          {t('settings.lyricsPreviewPrev')}
                        </p>
                      )}
                      <p
                        style={{
                          fontSize: `${previewActivePx}px`,
                          textShadow:
                            draft.lyricsStyle === 'minimal'
                              ? '0 2px 10px rgba(0,0,0,0.5)'
                              : '0 0 24px rgba(var(--vybe-accent-text-rgb), 0.45), 0 2px 12px rgba(0,0,0,0.65)',
                        }}
                        className="font-display font-bold text-white leading-snug transition-all duration-150"
                      >
                        {t('settings.lyricsPreviewActive')}
                      </p>
                      {!singleLineOnlyPreview && (
                        <p
                          style={{
                            fontSize: `${previewInactivePx}px`,
                            opacity: previewInactiveOpacity,
                          }}
                          className="font-display font-medium text-zinc-200 leading-snug transition-all duration-150"
                        >
                          {t('settings.lyricsPreviewNext')}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Animation Intensity */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    {t('settings.lyricsAnimation')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.lyricsAnimationDesc')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {(['low', 'medium', 'high'] as LyricIntensityLevel[]).map(
                    (lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          updateDraft({ lyricsAnimationIntensity: lvl })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draft.lyricsAnimationIntensity === lvl
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {intensityLevelLabel(lvl)}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Background Contrast */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    {t('settings.lyricsContrast')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.lyricsContrastDesc')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {(['low', 'medium', 'high'] as LyricIntensityLevel[]).map(
                    (lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          updateDraft({ lyricsBackdropContrast: lvl })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draft.lyricsBackdropContrast === lvl
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {intensityLevelLabel(lvl)}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Inactive Lyric Opacity */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    {t('settings.lyricsInactiveOpacity')}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {t('settings.lyricsInactiveOpacityDesc')}
                  </p>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[200px]">
                  <input
                    type="range"
                    min={15}
                    max={75}
                    value={draft.lyricsInactiveOpacity}
                    onChange={(e) =>
                      updateDraft({
                        lyricsInactiveOpacity: Number(e.target.value),
                      })
                    }
                    aria-label={t('settings.lyricsInactiveOpacity')}
                    className="flex-1 accent-white"
                  />
                  <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                    {draft.lyricsInactiveOpacity}%
                  </span>
                </div>
              </div>
            </div>

            {/* Mobile Canvas Lyrics Customization (Mobile Canvas + Lyrics ONLY) */}
            {(() => {
              const mobileCfg = normalizeMobileCanvasLyricsConfig(
                draft.mobileCanvasLyrics
              );
              const updateMobileLyrics = (
                patch: Partial<MobileCanvasLyricsConfig>
              ) => {
                updateDraft({
                  mobileCanvasLyrics: {
                    ...mobileCfg,
                    ...patch,
                  },
                });
              };
              const mobileStyles: {
                id: MobileLyricsAnimationStyle;
                title: string;
                desc: string;
              }[] = [
                {
                  id: 'smooth-flow',
                  title: t('settings.mobileLyricsStyleSmoothFlow'),
                  desc: t('settings.mobileLyricsStyleSmoothFlowDesc'),
                },
                {
                  id: 'soft-fade',
                  title: t('settings.mobileLyricsStyleSoftFade'),
                  desc: t('settings.mobileLyricsStyleSoftFadeDesc'),
                },
                {
                  id: 'floating',
                  title: t('settings.mobileLyricsStyleFloating'),
                  desc: t('settings.mobileLyricsStyleFloatingDesc'),
                },
                {
                  id: 'focus',
                  title: t('settings.mobileLyricsStyleFocus'),
                  desc: t('settings.mobileLyricsStyleFocusDesc'),
                },
                {
                  id: 'minimal',
                  title: t('settings.mobileLyricsStyleMinimal'),
                  desc: t('settings.mobileLyricsStyleMinimalDesc'),
                },
              ];
              const sizeQuickPresets = [
                { label: t('settings.levelSmall'), scale: 95 },
                { label: t('settings.levelMedium'), scale: 116 },
                { label: t('settings.levelLarge'), scale: 130 },
                { label: t('settings.lyricsSizeXLarge'), scale: 145 },
              ];

              return (
                <div
                  data-testid="mobile-canvas-lyrics-settings"
                  className="vybe-glass-subtle rounded-2xl border border-white/10 p-4 sm:p-5 space-y-5 mt-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Smartphone className="w-4 h-4 vybe-adaptive-text" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                          {t('settings.mobileLyricsTitle')}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5 leading-snug">
                          {t('settings.mobileLyricsSubtitle')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft({
                          mobileCanvasLyrics: {
                            ...DEFAULT_MOBILE_CANVAS_LYRICS,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('settings.mobileLyricsReset')}</span>
                    </button>
                  </div>

                  {/* Interactive Live Preview */}
                  <MobileCanvasLyricsPreview
                    config={mobileCfg}
                    reducedMotion={draft.reducedMotion}
                    linesText={[
                      t('settings.mobileLyricsSample1'),
                      t('settings.mobileLyricsSample2'),
                      t('settings.mobileLyricsSample3'),
                      t('settings.mobileLyricsSample4'),
                    ]}
                    previewLabel={t('settings.mobileLyricsPreviewLabel')}
                    playLabel={t('settings.mobileLyricsPlayPreview')}
                    pauseLabel={t('settings.mobileLyricsPausePreview')}
                    nextLineLabel={t('settings.mobileLyricsNextPreview')}
                  />

                  <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/20">
                    {/* A. Font Size Presets + Slider */}
                    <div className="p-3.5 sm:p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-white">
                            {t('settings.mobileLyricsFontSize')}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {t('settings.mobileLyricsFontSizeDesc')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                          {sizeQuickPresets.map((preset) => (
                            <button
                              key={preset.scale}
                              type="button"
                              onClick={() =>
                                updateMobileLyrics({
                                  fontSizeScale: preset.scale,
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                mobileCfg.fontSizeScale === preset.scale
                                  ? 'vybe-adaptive-selected'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={85}
                          max={150}
                          step={1}
                          value={mobileCfg.fontSizeScale}
                          onChange={(e) =>
                            updateMobileLyrics({
                              fontSizeScale: Number(e.target.value),
                            })
                          }
                          aria-label={t('settings.mobileLyricsFontSize')}
                          style={{ accentColor: 'var(--vybe-accent-text)' }}
                          className="flex-1"
                        />
                        <span className="text-xs font-mono-tabular text-white w-12 text-right">
                          {mobileCfg.fontSizeScale}%
                        </span>
                      </div>
                    </div>

                    {/* B. Line Spacing */}
                    <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          {t('settings.mobileLyricsSpacing')}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t('settings.mobileLyricsSpacingDesc')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            {
                              id: 'compact',
                              label: t('settings.mobileLyricsSpacingCompact'),
                            },
                            {
                              id: 'normal',
                              label: t('settings.mobileLyricsSpacingNormal'),
                            },
                            {
                              id: 'spacious',
                              label: t('settings.mobileLyricsSpacingSpacious'),
                            },
                          ] as { id: MobileLyricsSpacing; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateMobileLyrics({ lineSpacing: opt.id })
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mobileCfg.lineSpacing === opt.id
                                ? 'bg-white/20 text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* C. Animation Style */}
                    <div className="p-3.5 sm:p-4 space-y-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          {t('settings.mobileLyricsStyle')}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t('settings.mobileLyricsStyleDesc')}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {mobileStyles.map((st) => {
                          const selected = mobileCfg.animationStyle === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                updateMobileLyrics({ animationStyle: st.id })
                              }
                              className={`p-3 rounded-xl text-left border transition-all ${
                                selected
                                  ? 'vybe-adaptive-subtle shadow-md'
                                  : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.08]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  {st.title}
                                </span>
                                {selected && (
                                  <Check className="w-3.5 h-3.5 vybe-adaptive-text shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                                {st.desc}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* D. Animation Speed */}
                    <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          {t('settings.mobileLyricsSpeed')}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t('settings.mobileLyricsSpeedDesc')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            {
                              id: 'slow',
                              label: t('settings.mobileLyricsSpeedSlow'),
                            },
                            {
                              id: 'normal',
                              label: t('settings.mobileLyricsSpeedNormal'),
                            },
                            {
                              id: 'fast',
                              label: t('settings.mobileLyricsSpeedFast'),
                            },
                          ] as { id: MobileLyricsSpeed; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateMobileLyrics({ animationSpeed: opt.id })
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mobileCfg.animationSpeed === opt.id
                                ? 'bg-white/20 text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* E. Active Lyric Emphasis */}
                    <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          {t('settings.mobileLyricsEmphasis')}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t('settings.mobileLyricsEmphasisDesc')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            {
                              id: 'subtle',
                              label: t('settings.mobileLyricsEmphasisSubtle'),
                            },
                            {
                              id: 'balanced',
                              label: t('settings.mobileLyricsEmphasisBalanced'),
                            },
                            {
                              id: 'strong',
                              label: t('settings.mobileLyricsEmphasisStrong'),
                            },
                          ] as { id: MobileLyricsEmphasis; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateMobileLyrics({ emphasis: opt.id })
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mobileCfg.emphasis === opt.id
                                ? 'bg-white/20 text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* F. Lyrics Position */}
                    <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          {t('settings.mobileLyricsPosition')}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {t('settings.mobileLyricsPositionDesc')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                        {(
                          [
                            {
                              id: 'above-center',
                              label: t('settings.mobileLyricsPositionAbove'),
                            },
                            {
                              id: 'center',
                              label: t('settings.mobileLyricsPositionCenter'),
                            },
                            {
                              id: 'below-center',
                              label: t('settings.mobileLyricsPositionBelow'),
                            },
                          ] as { id: MobileLyricsPosition; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateMobileLyrics({ position: opt.id })
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mobileCfg.position === opt.id
                                ? 'bg-white/20 text-white'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>
        );
        })()}

        {/* 5. Clock Appearance */}
        {showSection('clock') && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('settings.clockTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('settings.clockSubtitle', { preset: activePresetName })}
                </p>
              </div>
              <button
                type="button"
                onClick={resetDraftClock}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-200 hover:bg-white/15 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('settings.restoreClockDefaults')}</span>
              </button>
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
                    {t('settings.clockHiddenNotice')}
                  </div>
                )}
              </div>
              <span className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/45 text-zinc-300 border border-white/10 backdrop-blur-md">
                {t('settings.clockLivePreview')}
              </span>
            </div>

            {/* 6 Typography Styles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {CLOCK_FONT_STYLES.map((styleOpt) => {
                const active = draftClock.fontStyle === styleOpt.id;
                const copy = clockFontCopy(styleOpt.id);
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
                      {copy.name}
                    </p>
                    <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                      {copy.desc}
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
                    <p className="text-sm font-medium text-white">
                      {t('settings.clockVisible')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.clockVisibleDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftClock.visible}
                    onClick={() =>
                      updateDraftClock({ visible: !draftClock.visible })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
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

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    {t('settings.clockFormat')}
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
                        {fmt === '12h'
                          ? t('settings.clock12h')
                          : t('settings.clock24h')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    {t('settings.clockShowSeconds')}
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
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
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
                    {t('settings.clockShowDate')}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftClock.showDate}
                    onClick={() =>
                      updateDraftClock({ showDate: !draftClock.showDate })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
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
                  <p className="text-sm font-medium text-white">
                    {t('settings.clockSizePresets')}
                  </p>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'small', label: t('settings.levelSmall') },
                        { id: 'medium', label: t('settings.levelMedium') },
                        { id: 'large', label: t('settings.levelLarge') },
                        { id: 'xlarge', label: t('settings.clockXLarge') },
                      ] as { id: ClockSizePreset; label: string }[]
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() =>
                          updateDraftClock({
                            sizePreset: sz.id,
                            fontSizePx: CLOCK_SIZE_PRESET_PX[sz.id],
                          })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draftClock.sizePreset === sz.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>{t('settings.clockFontSize')}</span>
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
                      <span>{t('settings.clockLetterSpacing')}</span>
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
                      <span>{t('settings.clockLineHeight')}</span>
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
                      <span>{t('settings.clockScaleX')}</span>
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
                      <span>{t('settings.clockScaleY')}</span>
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
                      <span>{t('settings.clockDateSize')}</span>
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
                      {t('settings.clockColorSource')}
                    </span>
                    {(
                      [
                        { id: 'song', label: t('settings.accentSongTheme') },
                        { id: 'artwork', label: t('settings.accentArtwork') },
                        { id: 'custom', label: t('settings.accentCustom') },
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
                        aria-label={t('settings.clockColorSource')}
                        value={draftClock.customColor}
                        onChange={(e) =>
                          updateDraftClock({ customColor: e.target.value })
                        }
                        className="w-8 h-7 rounded cursor-pointer bg-transparent border border-white/20"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftClock.gradientText}
                        onChange={(e) =>
                          updateDraftClock({ gradientText: e.target.checked })
                        }
                        className="accent-white rounded"
                      />
                      <span>{t('settings.clockGradientText')}</span>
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
                      <span>{t('settings.clockGlassPanel')}</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>{t('settings.clockOpacity')}</span>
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
                      <span>{t('settings.clockGlow')}</span>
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
                      <span>{t('settings.clockShadow')}</span>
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
                      <span>{t('settings.clockExtrusion')}</span>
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
                      <span>{t('settings.clockReflection')}</span>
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
                          ? t('settings.clockGlassTransparency')
                          : t('settings.clockBackdropContrast')}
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
            {/* Immersive Mode & Auto-Hide */}
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('settings.visibilityTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('settings.immersiveSubtitle')}
                </p>
              </div>
              <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
                {/* Auto-Hide Enable / Disable Switch */}
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.autoHideToggle')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.autoHideToggleDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAutoHideEnabled}
                    aria-label={t('settings.autoHideToggle')}
                    onClick={() =>
                      updateDraft({
                        visibilityMode: isAutoHideEnabled ? 'always' : 'auto-5s',
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      isAutoHideEnabled ? 'bg-white/85' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        isAutoHideEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Inactivity Delay Selector (only active when Auto-Hide is enabled) */}
                {isAutoHideEnabled && (
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">
                        {t('settings.autoHideDelayTitle')}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {t('settings.autoHideDelayDesc')}
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label={t('settings.autoHideDelayTitle')}
                      className="flex flex-wrap items-center gap-1.5 shrink-0"
                    >
                      {autoHideDelays.map((opt) => {
                        const active = draft.visibilityMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateDraft({ visibilityMode: opt.id })}
                            aria-pressed={active}
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold tabular-nums transition-all border ${
                              active
                                ? 'bg-white text-zinc-950 border-white shadow-sm'
                                : 'bg-white/[0.06] text-zinc-300 border-white/10 hover:bg-white/12 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Manual Immersive Toggle (Hide controls only on explicit toggle) */}
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('visibility.manualImmersive')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('visibility.manualImmersiveDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.visibilityMode === 'manual-immersive'}
                    aria-label={t('visibility.manualImmersive')}
                    onClick={() =>
                      updateDraft({
                        visibilityMode:
                          draft.visibilityMode === 'manual-immersive'
                            ? 'always'
                            : 'manual-immersive',
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      draft.visibilityMode === 'manual-immersive'
                        ? 'bg-white/85'
                        : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draft.visibilityMode === 'manual-immersive'
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {/* Hands-Free Conversational Mode & Silence Sensitivity */}
                <div className="p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">
                        {t('vybo.settingsHandsFreeTitle')}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {t('vybo.settingsHandsFreeDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(draft.vyboHandsFreeEnabled)}
                      aria-label={t('vybo.settingsHandsFreeTitle')}
                      data-testid="settings-vybo-handsfree-toggle"
                      onClick={() => {
                        if (draft.vyboHandsFreeEnabled) {
                          setVyboConsentPromptOpen(false);
                          updateDraft({ vyboHandsFreeEnabled: false });
                        } else if (draft.vyboHandsFreeConsentGranted) {
                          updateDraft({ vyboHandsFreeEnabled: true });
                        } else {
                          setVyboConsentPromptOpen((v) => !v);
                        }
                      }}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                        draft.vyboHandsFreeEnabled ? 'bg-white/85' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                          draft.vyboHandsFreeEnabled
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {vyboConsentPromptOpen && !draft.vyboHandsFreeConsentGranted && (
                    <div className="rounded-xl bg-white/[0.06] border border-white/15 p-3.5 space-y-2.5">
                      <p className="text-xs font-semibold text-white">
                        {t('vybo.consentTitle')}
                      </p>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {t('vybo.consentBody')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            updateDraft({
                              vyboHandsFreeConsentGranted: true,
                              vyboHandsFreeEnabled: true,
                            });
                            setVyboConsentPromptOpen(false);
                          }}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors"
                        >
                          {t('vybo.consentEnable')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setVyboConsentPromptOpen(false)}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white/10 text-zinc-200 text-xs font-medium hover:bg-white/15 transition-colors"
                        >
                          {t('vybo.consentManualOnly')}
                        </button>
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1.5 text-xs text-zinc-300">
                    <div className="flex justify-between gap-2">
                      <span>{t('vybo.settingsSilenceTimeout')}</span>
                      <span className="font-mono-tabular">
                        {((draft.vyboSilenceTimeoutMs ?? 1500) / 1000).toFixed(1)} s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1200}
                      max={2500}
                      step={100}
                      value={Math.max(
                        1200,
                        Math.min(2500, draft.vyboSilenceTimeoutMs ?? 1500)
                      )}
                      aria-label={t('vybo.settingsSilenceTimeout')}
                      data-testid="settings-vybo-silence-slider"
                      onChange={(e) =>
                        updateDraft({
                          vyboSilenceTimeoutMs: Number(e.target.value),
                        })
                      }
                      className="w-full accent-white"
                    />
                    <p className="text-[11px] text-zinc-400">
                      {t('vybo.settingsSilenceTimeoutDesc')}
                    </p>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-xs">
                    <div className="text-zinc-300">
                      <span>{t('vybo.settingsConsentStatus')}: </span>
                      <span className="font-medium text-white">
                        {draft.vyboHandsFreeConsentGranted
                          ? t('vybo.settingsConsentGranted')
                          : t('vybo.settingsConsentNotGranted')}
                      </span>
                    </div>
                    {draft.vyboHandsFreeConsentGranted && (
                      <button
                        type="button"
                        onClick={() => {
                          setVyboConsentPromptOpen(false);
                          updateDraft({
                            vyboHandsFreeConsentGranted: false,
                            vyboHandsFreeEnabled: false,
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/15 text-[11px] text-zinc-200 transition-colors"
                      >
                        {t('common.reset')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Motion, Atmosphere & Output */}
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-white">
                {t('settings.motionAtmosphereTitle')}
              </h2>
              <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.bgCanvasIntensity')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.bgCanvasIntensityDesc')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[200px]">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draft.backgroundIntensity}
                      onChange={(e) =>
                        updateDraft({
                          backgroundIntensity: Number(e.target.value),
                        })
                      }
                      aria-label={t('settings.bgCanvasIntensity')}
                      className="flex-1 accent-white"
                    />
                    <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                      {draft.backgroundIntensity}%
                    </span>
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.reducedMotion')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.reducedMotionDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.reducedMotion}
                    onClick={() =>
                      updateDraft({ reducedMotion: !draft.reducedMotion })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      draft.reducedMotion ? 'bg-white/80' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draft.reducedMotion ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('settings.masterVolume')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('settings.masterVolumeDesc')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 w-full sm:w-auto sm:min-w-[200px]">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(draft.volume * 100)}
                      onChange={(e) =>
                        updateDraft({
                          volume: Math.max(
                            0,
                            Math.min(1, Number(e.target.value) / 100)
                          ),
                        })
                      }
                      aria-label={t('settings.masterVolume')}
                      className="flex-1 accent-white"
                    />
                    <span className="text-xs font-mono-tabular text-zinc-200 w-10 text-right">
                      {Math.round(draft.volume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Smart Quick Preview Preferences */}
                <div className="p-4 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      {t('quickPreview.settingsTitle')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('quickPreview.settingsDesc')}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    <span className="text-xs text-zinc-300">
                      {t('quickPreview.settingsDurationLabel')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[0, 15, 20, 30].map((sec) => {
                        const selected =
                          (draft.quickPreviewDurationSec ?? 0) === sec;
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              updateDraft({ quickPreviewDurationSec: sec })
                            }
                            className={`min-h-[34px] px-3 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors ${
                              selected
                                ? 'bg-white text-zinc-950 border-white'
                                : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/[0.12]'
                            }`}
                          >
                            {sec === 0 ? t('quickPreview.durationFull') : `${sec}s`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <span className="text-xs text-zinc-300">
                      {t('quickPreview.settingsStartModeLabel')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['start', 'quickPreview.settingsStartBeginning'],
                          [
                            'highlight_or_midpoint',
                            'quickPreview.settingsStartMidpoint',
                          ],
                        ] as const
                      ).map(([mode, labelKey]) => {
                        const selected =
                          (draft.quickPreviewStartMode ?? 'start') === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              updateDraft({ quickPreviewStartMode: mode })
                            }
                            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                              selected
                                ? 'bg-white text-zinc-950 border-white font-semibold'
                                : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:bg-white/[0.12]'
                            }`}
                          >
                            {t(labelKey)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Extensible Music Sources */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    {t('settings.sourcesTitle')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {t('settings.sourcesSubtitle')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'all', label: t('settings.musicSourceAll') },
                        {
                          id: 'spotify',
                          label: t('settings.musicSourceSpotify'),
                        },
                        { id: 'local', label: t('settings.musicSourceLocal') },
                      ] as { id: MusicSourceFilter; label: string }[]
                    ).map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() =>
                          updateDraft({ activeMusicSource: src.id })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          draft.activeMusicSource === src.id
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
                    accept="audio/mpeg,.mp3,audio/*,video/*"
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
                    <span>{t('sources.loadLocal')}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {providers.map((provider) => {
                  const capEntries = [
                    { key: 'search', label: t('settings.capSearch') },
                    { key: 'metadata', label: t('settings.capMetadata') },
                    { key: 'artwork', label: t('settings.capArtwork') },
                    { key: 'artistProfiles', label: t('settings.capArtists') },
                    { key: 'albumDiscovery', label: t('settings.capAlbums') },
                    { key: 'playback', label: t('settings.capPlayback') },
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
                              ? t('sources.connected')
                              : provider.status === 'pending-configuration'
                                ? t('sources.pendingConfig')
                                : t('sources.notConfigured')}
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
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  {spotifyStatus.avatarUrl && !spotifyAvatarFailed && (
                                    <img
                                      src={spotifyStatus.avatarUrl}
                                      alt={
                                        spotifyStatus.displayName ||
                                        t('settings.spotifyUserFallback')
                                      }
                                      referrerPolicy="no-referrer"
                                      onError={() => setSpotifyAvatarFailed(true)}
                                      className="w-7 h-7 rounded-lg object-cover border border-emerald-400/35 shrink-0"
                                    />
                                  )}
                                  <p className="text-[11px] text-emerald-200/90 truncate">
                                    {t('settings.spotifyAccountLabel', {
                                      name:
                                        spotifyStatus.displayName ||
                                        t('settings.spotifyUserFallback'),
                                      product: isSpotifyPremium
                                        ? 'Premium'
                                        : isSpotifyFree
                                          ? 'Free'
                                          : spotifyStatus.product ||
                                            t('settings.freeTier'),
                                    })}
                                  </p>
                                </div>
                                <p className="text-[11px] text-zinc-300/90 leading-snug">
                                  {isSpotifyPremium
                                    ? t('account.spotifyTierPremiumSummary')
                                    : t('account.spotifyTierFreeSummary')}
                                </p>
                                {(spotifyStatus.developerModeLimited ||
                                  Boolean(spotifyStatus.apiAccessError)) && (
                                  <div
                                    role="alert"
                                    className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2.5 space-y-0.5"
                                  >
                                    <p className="text-[11px] font-semibold text-amber-200">
                                      {t('account.spotifyDevModeTitle')}
                                    </p>
                                    <p className="text-[10px] text-amber-100/85 leading-snug">
                                      {spotifyStatus.apiAccessError?.message ||
                                        t('account.spotifyDevModeDesc')}
                                    </p>
                                  </div>
                                )}
                                {spotifyStatus.needsScopeReconnect && (
                                  <button
                                    type="button"
                                    onClick={handleSpotifyConnect}
                                    disabled={spotifyBusy}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-50 transition-colors"
                                  >
                                    {t('settings.spotifyReconnectScopes')}
                                  </button>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmSwitchSpotify(true)}
                                    disabled={spotifyBusy}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/12 hover:bg-white/20 text-white disabled:opacity-50 transition-colors"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                    <span>{t('account.spotifySwitchBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSpotifyConnect}
                                    disabled={spotifyBusy}
                                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 disabled:opacity-50 transition-colors"
                                  >
                                    {t('settings.spotifyReconnect')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSpotifyRefresh}
                                    disabled={spotifyBusy}
                                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 disabled:opacity-50 transition-colors"
                                  >
                                    {t('common.refresh')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSpotifyDisconnect}
                                    disabled={spotifyBusy}
                                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-rose-500/20 text-zinc-100 hover:text-rose-100 disabled:opacity-50 transition-colors"
                                  >
                                    {spotifyBusy
                                      ? t('settings.spotifyWorking')
                                      : t('settings.spotifyDisconnect')}
                                  </button>
                                </div>
                                {confirmSwitchSpotify && (
                                  <div className="rounded-xl bg-white/[0.06] border border-white/20 p-2.5 space-y-2">
                                    <p className="text-[11px] font-semibold text-white">
                                      {t('account.spotifySwitchConfirmTitle')}
                                    </p>
                                    <p className="text-[10px] text-zinc-300 leading-relaxed">
                                      {t('account.spotifySwitchConfirmBody')}
                                    </p>
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={spotifyBusy}
                                        onClick={() => setConfirmSwitchSpotify(false)}
                                        className="px-2.5 py-1 rounded-lg text-[10px] font-medium bg-white/10 hover:bg-white/20 text-zinc-200"
                                      >
                                        {t('common.cancel')}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={spotifyBusy}
                                        onClick={() => void handleConfirmSwitchSpotify()}
                                        className="px-2.5 py-1 rounded-lg text-[10px] font-semibold vybe-adaptive-accent"
                                      >
                                        {t('account.spotifySwitchProceed')}
                                      </button>
                                    </div>
                                  </div>
                                )}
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
                                    ? t('settings.connectPkceTooltip')
                                    : t('settings.missingEnvVarsList', {
                                        vars: (
                                          spotifyStatus?.missingEnvVars ||
                                          spotifyStatus?.requiredEnvVars || [
                                            'SPOTIFY_CLIENT_ID',
                                            'SPOTIFY_REDIRECT_URI',
                                          ]
                                        ).join(', '),
                                      })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 disabled:bg-white/[0.05] disabled:text-zinc-400 disabled:cursor-not-allowed transition-colors"
                              >
                                {spotifyBusy
                                  ? t('settings.spotifyOpening')
                                  : spotifyStatus?.configured
                                    ? t('nav.connectSpotify')
                                    : t('settings.missingServerConfig', {
                                        vars:
                                          spotifyStatus?.missingEnvVars?.join(
                                            ' & '
                                          ) || t('settings.serverConfigWord'),
                                      })}
                              </button>
                            )}
                            {spotifyActionMsg && (
                              <p className="text-[10px] text-zinc-300">
                                {spotifyActionMsg}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                          {capEntries.map(({ key, label }) => {
                            const supported = provider.capabilityDetails[key];
                            return (
                              <div
                                key={key}
                                className={`flex items-center gap-1.5 text-[11px] ${
                                  supported ? 'text-zinc-200' : 'text-zinc-500'
                                }`}
                              >
                                {supported ? (
                                  <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                ) : (
                                  <Minus className="w-3 h-3 text-zinc-500 shrink-0" />
                                )}
                                <span className="truncate">{label}</span>
                              </div>
                            );
                          })}
                        </div>
                        {provider.id === 'spotify' && spotifyStatus?.authenticated && (
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t border-white/10">
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-200">
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="truncate">
                                {t('account.spotifyCapPreviews')}
                              </span>
                            </div>
                            <div
                              className={`flex items-center gap-1.5 text-[11px] ${
                                isSpotifyPremium && !spotifyStatus.apiAccessError
                                  ? 'text-zinc-200'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {isSpotifyPremium && !spotifyStatus.apiAccessError ? (
                                <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                              ) : (
                                <Minus className="w-3 h-3 text-zinc-500 shrink-0" />
                              )}
                              <span className="truncate">
                                {t('account.spotifyCapFullPlayback')}
                              </span>
                            </div>
                          </div>
                        )}
                        <p className="text-[10px] text-zinc-400">
                          {t('settings.authLabel', {
                            req: provider.authRequirement,
                          })}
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
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ShieldAlert
                        className={`w-4 h-4 shrink-0 ${
                          spotifyCompatibility.drmSupported
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      />
                      <h3 className="text-sm font-semibold text-white">
                        {t('settings.drmTitle')}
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
                          ? t('settings.drmReady')
                          : t('settings.drmUnavailable')}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300/90 leading-relaxed max-w-2xl">
                      {spotifyCompatibility.drmSupported
                        ? t('settings.drmReadyDesc')
                        : spotifyCompatibility.reason ||
                          t('settings.drmFallbackDesc', {
                            browser: spotifyCompatibility.browserName,
                          })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshSpotifyCompatibility()}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t('settings.recheckDrm')}</span>
                    </button>
                    <a
                      href={
                        currentTrack?.externalUrl || 'https://open.spotify.com/'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/25 transition-colors"
                    >
                      <span>{t('common.openInSpotify')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {spotifyStatus?.authenticated && (
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-white">
                        <MonitorSpeaker className="w-4 h-4 text-zinc-300" />
                        <span>{t('player.connectDevices')}</span>
                      </div>
                      {!isSpotifyFree && (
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
                          <span>{t('player.refreshDevices')}</span>
                        </button>
                      )}
                    </div>

                    {isSpotifyFree ? (
                      <p className="text-xs text-zinc-300/90 leading-relaxed">
                        {t('player.freeConnectNotice')}
                      </p>
                    ) : spotifyDevices.length === 0 ? (
                      <p className="text-xs text-zinc-400">
                        {t('player.noDevicesFound')}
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
                                  {dev.isActive
                                    ? ` · ${t('player.deviceActive')}`
                                    : ''}
                                  {dev.isRestricted
                                    ? ` · ${t('player.deviceRestricted')}`
                                    : ''}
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
                                {currentTrack?.spotifyUri
                                  ? t('player.playHere')
                                  : t('player.useDevice')}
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

            {/* VYBO Companion & Spoken Voice Settings */}
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {t('vybo.settingsTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {t('vybo.settingsSubtitle')}
                </p>
              </div>
              <div className="vybe-glass-subtle rounded-2xl divide-y divide-white/10">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      {t('vybo.settingsAutoSpeak')}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t('vybo.settingsAutoSpeakDesc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(draft.vyboVoiceAutoSpeak)}
                    aria-label={t('vybo.settingsAutoSpeak')}
                    onClick={() =>
                      updateDraft({
                        vyboVoiceAutoSpeak: !draft.vyboVoiceAutoSpeak,
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      draft.vyboVoiceAutoSpeak ? 'bg-white/85' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                        draft.vyboVoiceAutoSpeak
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    {t('vybo.settingsVoiceLang')}
                  </span>
                  <div className="flex flex-wrap items-center p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'auto', label: t('vybo.settingsVoiceLangAuto') },
                        { id: 'es', label: 'Español' },
                        { id: 'en', label: 'English' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateDraft({ vyboVoiceLang: opt.id })}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          (draft.vyboVoiceLang || 'auto') === opt.id
                            ? 'bg-white/20 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs text-zinc-300 block">
                      {t('vybo.settingsVoiceCharacter')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['Puck', 'Charon', 'Kore', 'Aoede', 'Fenrir'] as const).map(
                        (vName) => (
                          <button
                            key={vName}
                            type="button"
                            onClick={() =>
                              updateDraft({ vyboVoiceName: vName })
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                              (draft.vyboVoiceName || 'Puck') === vName
                                ? 'bg-white/20 text-white border border-white/25'
                                : 'bg-white/[0.05] text-zinc-400 hover:text-white border border-transparent'
                            }`}
                          >
                            {vName}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <label className="space-y-1.5 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>{t('vybo.settingsVoiceVolume')}</span>
                      <span className="font-mono-tabular">
                        {Math.round((draft.vyboVoiceVolume ?? 0.9) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round((draft.vyboVoiceVolume ?? 0.9) * 100)}
                      onChange={(e) =>
                        updateDraft({
                          vyboVoiceVolume: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-white"
                    />
                  </label>
                </div>

                {/* VYBO Sound Effects (Independent from music playback) */}
                <div className="p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">
                        {t('vybo.settingsSfxEnabled')}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {t('vybo.settingsSfxEnabledDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.vyboSfxEnabled !== false}
                      aria-label={t('vybo.settingsSfxEnabled')}
                      data-testid="settings-vybo-sfx-toggle"
                      onClick={() => {
                        const nextEnabled = draft.vyboSfxEnabled === false;
                        updateDraft({ vyboSfxEnabled: nextEnabled });
                        if (nextEnabled) {
                          playVyboCue('success', {
                            enabled: true,
                            volume: draft.vyboSfxVolume ?? 0.45,
                          });
                        }
                      }}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                        draft.vyboSfxEnabled !== false ? 'bg-white/85' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-zinc-950 transition-transform ${
                          draft.vyboSfxEnabled !== false
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <label className="block space-y-1.5 text-xs text-zinc-300">
                    <div className="flex justify-between">
                      <span>{t('vybo.settingsSfxVolume')}</span>
                      <span className="font-mono-tabular">
                        {Math.round((draft.vyboSfxVolume ?? 0.45) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((draft.vyboSfxVolume ?? 0.45) * 100)}
                      disabled={draft.vyboSfxEnabled === false}
                      onChange={(e) => {
                        const nextVol = Number(e.target.value) / 100;
                        updateDraft({ vyboSfxVolume: nextVol });
                      }}
                      onMouseUp={() =>
                        playVyboCue('open', {
                          enabled: draft.vyboSfxEnabled !== false,
                          volume: draft.vyboSfxVolume ?? 0.45,
                        })
                      }
                      onTouchEnd={() =>
                        playVyboCue('open', {
                          enabled: draft.vyboSfxEnabled !== false,
                          volume: draft.vyboSfxVolume ?? 0.45,
                        })
                      }
                      className="w-full accent-white disabled:opacity-45"
                    />
                  </label>
                </div>

                {/* Microphone Device Selector */}
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white flex items-center gap-2">
                        <Mic className="w-4 h-4 text-zinc-300 shrink-0" />
                        <span>{t('vybo.settingsMicTitle')}</span>
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {t('vybo.settingsMicDesc')}
                      </p>
                    </div>
                    {vyboMicSupported && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshVyboMics()}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t('vybo.settingsMicRefresh')}</span>
                      </button>
                    )}
                  </div>

                  {!vyboMicSupported ? (
                    <p className="text-xs text-zinc-400">
                      {t('vybo.settingsMicUnsupported')}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <select
                        aria-label={t('vybo.settingsMicTitle')}
                        data-testid="settings-vybo-mic-select"
                        value={draft.vyboMicDeviceId || ''}
                        onChange={(e) =>
                          updateDraft({ vyboMicDeviceId: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-white/40"
                      >
                        <option value="">{t('vybo.settingsMicDefault')}</option>
                        {vyboMicDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>

                      {!vyboMicLabelsOk && (
                        <p className="text-[11px] text-zinc-400">
                          {t('vybo.settingsMicUnlockHint')}
                        </p>
                      )}

                      {vyboMicError && (
                        <p className="text-[11px] text-amber-200">
                          {vyboMicError}
                        </p>
                      )}

                      {Boolean(draft.vyboMicDeviceId) && (
                        <p className="text-[11px] text-zinc-400">
                          {vyboServerTranscribeReady
                            ? t('vybo.settingsMicSelectedReady')
                            : t('vybo.settingsMicFallbackNote')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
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
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity className="w-4 h-4 text-zinc-400 group-hover:text-white transition-colors shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-white">
                      {t('settings.diagTitle')}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {t('settings.diagSubtitle')}
                    </p>
                  </div>
                </div>
                <span className="p-1.5 rounded-lg bg-white/[0.06] text-zinc-300 shrink-0">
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
                      {t('settings.activeMusicSourceLabel')}{' '}
                      <strong className="text-white">
                        {draft.activeMusicSource}
                      </strong>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={loadDiagnostics}
                        disabled={diagLoading}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`}
                        />
                        <span>{t('common.refresh')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await clearAllPersistentCache();
                          setCacheClearedNote(t('settings.cacheCleared'));
                          void loadDiagnostics();
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-rose-500/20 text-zinc-200 hover:text-rose-100 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('settings.clearCache')}</span>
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
                        ? t('settings.diagLoading')
                        : t('settings.diagUnavailable')}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {/* Spotify OAuth & Permissions */}
                      <div className="rounded-xl bg-black/25 border border-white/10 p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            {t('settings.diagSpotifyIntegration')}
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
                              ? t('settings.diagAuthStatusAuth', {
                                  product:
                                    diagSnapshot.spotify.product || 'account',
                                })
                              : diagSnapshot.spotify.configured
                                ? t('settings.diagAuthStatusReady')
                                : t('settings.diagAuthStatusMissing')}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-1 text-[11px] text-zinc-300 font-mono-tabular">
                          <span className="text-zinc-400">
                            {t('settings.diagClientRedirect')}
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.hasClientId
                              ? t('settings.diagSet')
                              : t('settings.diagMissing')}{' '}
                            /{' '}
                            {diagSnapshot.spotify.hasRedirectUri
                              ? t('settings.diagSet')
                              : t('settings.diagMissing')}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagPersonalization')}
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.canPersonalize
                              ? t('settings.diagGranted')
                              : t('settings.diagMissing')}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagLibraryFollow')}
                          </span>
                          <span className="text-right">
                            {diagSnapshot.spotify.canModifyLibrary
                              ? t('settings.diagYes')
                              : t('settings.diagNo')}{' '}
                            /{' '}
                            {diagSnapshot.spotify.canFollow
                              ? t('settings.diagYes')
                              : t('settings.diagNo')}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagChromeSdk')}
                          </span>
                          <span className="text-right">
                            {spotifySdkReady
                              ? t('settings.diagReady')
                              : t('settings.diagInactive')}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 pt-1 border-t border-white/10 truncate">
                          {diagSnapshot.spotify.callbackPath}
                        </p>
                      </div>

                      {/* Server & Client Cache Efficiency */}
                      <div className="rounded-xl bg-black/25 border border-white/10 p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{t('settings.diagCacheDedup')}</span>
                          </span>
                          <span className="text-[10px] font-mono-tabular text-zinc-400">
                            {t('settings.diagIdbEntries', {
                              count: diagSnapshot.client.indexedDbEntries,
                            })}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-1 text-[11px] text-zinc-300 font-mono-tabular">
                          <span className="text-zinc-400">
                            {t('settings.diagServerMem')}
                          </span>
                          <span className="text-right">
                            {t('settings.diagEntries', {
                              count: diagSnapshot.cache.memoryEntries,
                            })}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagServerInflight')}
                          </span>
                          <span className="text-right">
                            {t('settings.diagActiveCount', {
                              count: diagSnapshot.cache.inflightRequests,
                            })}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagClientIdb')}
                          </span>
                          <span className="text-right">
                            {diagSnapshot.client.cacheHits} /{' '}
                            {diagSnapshot.client.cacheMisses}
                          </span>
                          <span className="text-zinc-400">
                            {t('settings.diagClientDedup')}
                          </span>
                          <span className="text-right">
                            {diagSnapshot.client.duplicatesPrevented}
                          </span>
                        </div>
                        {diagSnapshot.client.lastError && (
                          <p className="text-[11px] text-amber-200 pt-1 border-t border-white/10 truncate">
                            {t('settings.diagLastError')}{' '}
                            {diagSnapshot.client.lastError}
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
