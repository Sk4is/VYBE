import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_PLAYLISTS,
  DEMO_ALBUMS,
  DEMO_ARTISTS,
  DEMO_TRACKS,
} from '../data/catalog';
import {
  applyPaletteToCssVars,
  extractPaletteFromArtwork,
  lerpRgb,
} from '../services/colorEngine';
import { localDemoProvider } from '../services/musicProvider';
import {
  Album,
  AppView,
  Artist,
  AudioBandLevels,
  Playlist,
  RepeatMode,
  RGBTuple,
  ThemePalette,
  Track,
  VisibilityMode,
  VisualMode,
  VybeSettings,
} from '../types/music';

const STORAGE_KEYS = {
  settings: 'vybe_settings_v1',
  favorites: 'vybe_favorites_v1',
  savedAlbums: 'vybe_saved_albums_v1',
  playlists: 'vybe_playlists_v1',
} as const;

const prefersReducedMotionOS = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const DEFAULT_SETTINGS: VybeSettings = {
  visualMode: 'normal',
  visibilityMode: 'always',
  showClock: true,
  clockFormat: '12h',
  clockOpacity: 78,
  borderEnabled: true,
  borderIntensity: 75,
  borderAudioReactive: true,
  backgroundIntensity: 85,
  reducedMotion: prefersReducedMotionOS(),
  volume: 0.75,
};

function readNormalizedSettings(): VybeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VybeSettings> & {
      visibilityMode?: string;
    };
    let visibilityMode: VisibilityMode = DEFAULT_SETTINGS.visibilityMode;
    if (
      parsed.visibilityMode === 'always' ||
      parsed.visibilityMode === 'auto-3s' ||
      parsed.visibilityMode === 'auto-5s' ||
      parsed.visibilityMode === 'manual-immersive'
    ) {
      visibilityMode = parsed.visibilityMode;
    } else if (parsed.visibilityMode === 'auto-hide') {
      visibilityMode = 'auto-3s';
    }

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      visibilityMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface HistoryEntry {
  view: AppView;
  albumId: string | null;
  artistId: string | null;
  playlistId: string | null;
}

interface VybeContextValue {
  // Catalog
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  getTrackById: (id: string) => Track | undefined;
  getAlbumById: (id: string) => Album | undefined;
  getArtistById: (id: string) => Artist | undefined;

  // Playback state
  currentTrack: Track;
  currentAlbum: Album;
  queue: string[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isMuted: boolean;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;

  // Playback actions
  togglePlay: () => void;
  playTrack: (trackId: string, newQueue?: string[]) => void;
  playAlbum: (albumId: string, startIndex?: number) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  addToQueue: (trackId: string) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  resetQueueToAlbum: (albumId: string) => void;

  // Real Web Audio Analyser reader (returns live: false when unavailable)
  readAudioBands: () => AudioBandLevels;
  audioAnalyserAvailable: boolean;

  // Carousel selection
  carouselIndex: number;
  setCarouselIndex: (index: number) => void;

  // Library & Playlists
  favorites: string[];
  savedAlbums: string[];
  playlists: Playlist[];
  isFavoriteTrack: (trackId: string) => boolean;
  toggleFavoriteTrack: (trackId: string) => void;
  isAlbumSaved: (albumId: string) => boolean;
  toggleSaveAlbum: (albumId: string) => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrackId?: string
  ) => Playlist;
  renamePlaylist: (
    playlistId: string,
    name: string,
    description?: string
  ) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, index: number) => void;
  movePlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;

  // Navigation
  activeView: AppView;
  selectedAlbumId: string | null;
  selectedArtistId: string | null;
  selectedPlaylistId: string | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  canGoBack: boolean;
  goBack: () => void;
  navigateTo: (
    view: AppView,
    params?: { albumId?: string; artistId?: string; playlistId?: string }
  ) => void;

  // Settings & Theme
  settings: VybeSettings;
  updateSettings: (patch: Partial<VybeSettings>) => void;
  setVisualMode: (mode: VisualMode) => void;
  setVisibilityMode: (mode: VisibilityMode) => void;
  activePalette: ThemePalette;

  // Interface Visibility
  isUiHidden: boolean;
  revealControls: () => void;
  hideControlsManually: () => void;
  setMenuInteracting: (interacting: boolean) => void;
}

const VybeContext = createContext<VybeContextValue | null>(null);

export function VybeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<VybeSettings>(() =>
    readNormalizedSettings()
  );
  const [favorites, setFavorites] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favorites, ['trk-sol-1', 'trk-tid-1'])
  );
  const [savedAlbums, setSavedAlbums] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.savedAlbums, [
      'album-solstice',
      'album-tidal',
    ])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>(STORAGE_KEYS.playlists, DEFAULT_PLAYLISTS)
  );

  // Playback state
  const [queue, setQueue] = useState<string[]>(() => [
    ...DEMO_ALBUMS[0].trackIds,
    ...DEMO_ALBUMS[1].trackIds.slice(0, 2),
  ]);
  const [currentTrackId, setCurrentTrackId] = useState<string>(
    DEMO_TRACKS[0].id
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(DEMO_TRACKS[0].duration);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isQueueOpen, setIsQueueOpen] = useState<boolean>(true);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);

  // Navigation state
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  // Visibility state
  const [autoHidden, setAutoHidden] = useState<boolean>(false);
  const [manualHidden, setManualHidden] = useState<boolean>(false);
  const [menuInteracting, setMenuInteracting] = useState<boolean>(false);

  // Palette state
  const [activePalette, setActivePalette] = useState<ThemePalette>(
    DEMO_ALBUMS[0].fallbackPalette
  );
  const currentPaletteRef = useRef<ThemePalette>(DEMO_ALBUMS[0].fallbackPalette);
  const paletteAnimRef = useRef<number | null>(null);

  // Persistent Audio + Web Audio AnalyserNode refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const [audioAnalyserAvailable, setAudioAnalyserAvailable] =
    useState<boolean>(false);
  const loadedTrackIdRef = useRef<string | null>(null);
  const shouldAutoPlayOnLoadRef = useRef<boolean>(false);

  const tracks = useMemo(() => localDemoProvider.getTracks(), []);
  const albums = useMemo(() => localDemoProvider.getAlbums(), []);
  const artists = useMemo(() => localDemoProvider.getArtists(), []);

  const getTrackById = useCallback(
    (id: string) => tracks.find((t) => t.id === id),
    [tracks]
  );
  const getAlbumById = useCallback(
    (id: string) => albums.find((a) => a.id === id),
    [albums]
  );
  const getArtistById = useCallback(
    (id: string) => artists.find((a) => a.id === id),
    [artists]
  );

  const currentTrack = useMemo(
    () => getTrackById(currentTrackId) ?? tracks[0],
    [currentTrackId, getTrackById, tracks]
  );

  const currentAlbum = useMemo(
    () => getAlbumById(currentTrack.albumId) ?? albums[0],
    [currentTrack.albumId, getAlbumById, albums]
  );

  // Persist localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    } catch {
      // Ignore
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.savedAlbums,
        JSON.stringify(savedAlbums)
      );
    } catch {
      // Ignore
    }
  }, [savedAlbums]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(playlists));
    } catch {
      // Ignore
    }
  }, [playlists]);

  // Smooth ~2000ms palette transition when active song / album artwork changes
  useEffect(() => {
    let cancelled = false;
    const targetAlbum = currentAlbum;
    const artworkSource = currentTrack.artwork || targetAlbum.artwork;

    extractPaletteFromArtwork(artworkSource, targetAlbum.fallbackPalette).then(
      (targetPalette) => {
        if (cancelled) return;
        setActivePalette(targetPalette);

        if (paletteAnimRef.current !== null) {
          cancelAnimationFrame(paletteAnimRef.current);
          paletteAnimRef.current = null;
        }

        const startPalette = currentPaletteRef.current;
        const startDeep: RGBTuple = startPalette.deep ?? [16, 20, 28];
        const targetDeep: RGBTuple = targetPalette.deep ?? [16, 20, 28];

        if (settings.reducedMotion) {
          currentPaletteRef.current = targetPalette;
          applyPaletteToCssVars(targetPalette);
          return;
        }

        const durationMs = 2000;
        const startTime = performance.now();

        const step = (now: number) => {
          const rawT = Math.min(1, (now - startTime) / durationMs);
          const t =
            rawT < 0.5
              ? 4 * rawT * rawT * rawT
              : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

          const interpolated: ThemePalette = {
            primary: lerpRgb(startPalette.primary, targetPalette.primary, t),
            secondary: lerpRgb(
              startPalette.secondary,
              targetPalette.secondary,
              t
            ),
            accent: lerpRgb(startPalette.accent, targetPalette.accent, t),
            glow: lerpRgb(startPalette.glow, targetPalette.glow, t),
            deep: lerpRgb(startDeep, targetDeep, t),
          };

          currentPaletteRef.current = interpolated;
          applyPaletteToCssVars(interpolated);

          if (rawT < 1) {
            paletteAnimRef.current = requestAnimationFrame(step);
          } else {
            paletteAnimRef.current = null;
          }
        };

        paletteAnimRef.current = requestAnimationFrame(step);
      }
    );

    return () => {
      cancelled = true;
      if (paletteAnimRef.current !== null) {
        cancelAnimationFrame(paletteAnimRef.current);
        paletteAnimRef.current = null;
      }
    };
  }, [currentTrack.artwork, currentAlbum, settings.reducedMotion]);

  useEffect(() => {
    applyPaletteToCssVars(currentPaletteRef.current);
  }, []);

  // Create persistent audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Lazily attach Web Audio AnalyserNode on first user playback gesture
  const ensureAudioAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      source.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqBufferRef.current = new Uint8Array(
        new ArrayBuffer(analyser.frequencyBinCount)
      );
      setAudioAnalyserAvailable(true);
    } catch {
      setAudioAnalyserAvailable(false);
    }
  }, []);

  // Read live Bass, Midrange, Treble bands from Web Audio AnalyserNode
  const readAudioBands = useCallback((): AudioBandLevels => {
    const analyser = analyserRef.current;
    const buffer = freqBufferRef.current;
    const audio = audioRef.current;

    if (
      !analyser ||
      !buffer ||
      !audio ||
      audio.paused ||
      !settings.borderAudioReactive ||
      audioCtxRef.current?.state !== 'running'
    ) {
      return { bass: 0, mid: 0, treble: 0, overall: 0, live: false };
    }

    analyser.getByteFrequencyData(buffer);
    const len = buffer.length; // 128 bins at 22050/44100Hz
    if (len === 0) {
      return { bass: 0, mid: 0, treble: 0, overall: 0, live: false };
    }

    // Bass: low bins (0..5), Midrange: (6..28), Treble: (29..72)
    let bassSum = 0;
    const bassEnd = Math.min(len, 6);
    for (let i = 0; i < bassEnd; i++) bassSum += buffer[i];

    let midSum = 0;
    const midEnd = Math.min(len, 30);
    for (let i = bassEnd; i < midEnd; i++) midSum += buffer[i];

    let trebleSum = 0;
    const trebleEnd = Math.min(len, 76);
    for (let i = midEnd; i < trebleEnd; i++) trebleSum += buffer[i];

    const bass = bassEnd > 0 ? bassSum / (bassEnd * 255) : 0;
    const mid = midEnd > bassEnd ? midSum / ((midEnd - bassEnd) * 255) : 0;
    const treble =
      trebleEnd > midEnd ? trebleSum / ((trebleEnd - midEnd) * 255) : 0;
    const overall = bass * 0.5 + mid * 0.32 + treble * 0.18;

    return { bass, mid, treble, overall, live: true };
  }, [settings.borderAudioReactive]);

  // Load new track audio source only when currentTrack.id changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (loadedTrackIdRef.current !== currentTrack.id) {
      loadedTrackIdRef.current = currentTrack.id;
      const url = localDemoProvider.resolveAudioUrl(currentTrack);
      setCurrentTime(0);
      setDuration(currentTrack.duration);

      if (url) {
        audio.src = url;
        audio.load();
        if (shouldAutoPlayOnLoadRef.current) {
          ensureAudioAnalyser();
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
      }
    }
  }, [currentTrack, ensureAudioAnalyser]);

  // Sync volume & mute to audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, settings.volume));
  }, [settings.volume, isMuted]);

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    const currentIdx = queue.indexOf(currentTrack.id);

    let nextId: string;
    if (shuffle && queue.length > 1) {
      const candidates = queue.filter((id) => id !== currentTrack.id);
      nextId = candidates[Math.floor(Math.random() * candidates.length)];
    } else if (currentIdx === -1 || currentIdx === queue.length - 1) {
      if (repeat === 'off' && currentIdx === queue.length - 1) {
        setIsPlaying(false);
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        setCurrentTime(0);
        return;
      }
      nextId = queue[0];
    } else {
      nextId = queue[currentIdx + 1];
    }

    shouldAutoPlayOnLoadRef.current = true;
    setCurrentTrackId(nextId);
    const nextTrackObj = getTrackById(nextId);
    if (nextTrackObj) {
      const albumIdx = albums.findIndex((a) => a.id === nextTrackObj.albumId);
      if (albumIdx !== -1) setCarouselIndex(albumIdx);
    }
  }, [queue, currentTrack.id, shuffle, repeat, getTrackById, albums]);

  // Bind audio timeupdate & ended events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime);
    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      if (repeat === 'one') {
        audio.currentTime = 0;
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        nextTrack();
      }
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
    };
  }, [repeat, nextTrack]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      ensureAudioAnalyser();
      shouldAutoPlayOnLoadRef.current = true;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      shouldAutoPlayOnLoadRef.current = false;
      audio.pause();
      setIsPlaying(false);
    }
  }, [ensureAudioAnalyser]);

  const playTrack = useCallback(
    (trackId: string, newQueue?: string[]) => {
      const target = getTrackById(trackId);
      if (!target) return;

      ensureAudioAnalyser();

      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
      } else if (!queue.includes(trackId)) {
        setQueue((prev) => [trackId, ...prev]);
      }

      const albumIdx = albums.findIndex((a) => a.id === target.albumId);
      if (albumIdx !== -1) setCarouselIndex(albumIdx);

      if (trackId === currentTrack.id && audioRef.current) {
        audioRef.current.currentTime = 0;
        shouldAutoPlayOnLoadRef.current = true;
        audioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
        return;
      }

      shouldAutoPlayOnLoadRef.current = true;
      setCurrentTrackId(trackId);
    },
    [albums, currentTrack.id, ensureAudioAnalyser, getTrackById, queue]
  );

  const playAlbum = useCallback(
    (albumId: string, startIndex = 0) => {
      const album = getAlbumById(albumId);
      if (!album || album.trackIds.length === 0) return;
      const safeIdx = Math.max(
        0,
        Math.min(startIndex, album.trackIds.length - 1)
      );
      playTrack(album.trackIds[safeIdx], [...album.trackIds]);
    },
    [getAlbumById, playTrack]
  );

  const playPlaylist = useCallback(
    (playlistId: string, startIndex = 0) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl || pl.trackIds.length === 0) return;
      const safeIdx = Math.max(
        0,
        Math.min(startIndex, pl.trackIds.length - 1)
      );
      playTrack(pl.trackIds[safeIdx], [...pl.trackIds]);
    },
    [playlists, playTrack]
  );

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0) return;
    const currentIdx = queue.indexOf(currentTrack.id);
    const prevIdx = currentIdx <= 0 ? queue.length - 1 : currentIdx - 1;
    shouldAutoPlayOnLoadRef.current = true;
    setCurrentTrackId(queue[prevIdx]);
  }, [queue, currentTrack.id]);

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const clamped = Math.max(0, Math.min(seconds, audio.duration || duration));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(
    () =>
      setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    []
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setIsMuted(clamped === 0);
    setSettings((prev) => ({ ...prev, volume: clamped }));
  }, []);

  const toggleMute = useCallback(() => setIsMuted((m) => !m), []);

  const addToQueue = useCallback((trackId: string) => {
    setQueue((prev) => [...prev, trackId]);
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const resetQueueToAlbum = useCallback(
    (albumId: string) => {
      const album = getAlbumById(albumId);
      if (!album) return;
      setQueue([...album.trackIds]);
    },
    [getAlbumById]
  );

  // Favorites & Library
  const isFavoriteTrack = useCallback(
    (trackId: string) => favorites.includes(trackId),
    [favorites]
  );

  const toggleFavoriteTrack = useCallback((trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId)
        ? prev.filter((id) => id !== trackId)
        : [trackId, ...prev]
    );
  }, []);

  const isAlbumSaved = useCallback(
    (albumId: string) => savedAlbums.includes(albumId),
    [savedAlbums]
  );

  const toggleSaveAlbum = useCallback((albumId: string) => {
    setSavedAlbums((prev) =>
      prev.includes(albumId)
        ? prev.filter((id) => id !== albumId)
        : [albumId, ...prev]
    );
  }, []);

  // Playlists CRUD
  const createPlaylist = useCallback(
    (name: string, description = '', initialTrackId?: string): Playlist => {
      const trimmed = name.trim() || 'Untitled Playlist';
      const created: Playlist = {
        id: `pl-${Date.now()}`,
        name: trimmed,
        description: description.trim(),
        trackIds: initialTrackId ? [initialTrackId] : [],
        createdAt: Date.now(),
      };
      setPlaylists((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const renamePlaylist = useCallback(
    (playlistId: string, name: string, description?: string) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name: name.trim() || pl.name,
                description:
                  description !== undefined
                    ? description.trim()
                    : pl.description,
              }
            : pl
        )
      );
    },
    []
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      if (selectedPlaylistId === playlistId) {
        setActiveView('library');
        setSelectedPlaylistId(null);
      }
    },
    [selectedPlaylistId]
  );

  const addTrackToPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? { ...pl, trackIds: [...pl.trackIds, trackId] }
          : pl
      )
    );
  }, []);

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, index: number) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((_, idx) => idx !== index),
              }
            : pl
        )
      );
    },
    []
  );

  const movePlaylistTrack = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= pl.trackIds.length ||
            toIndex >= pl.trackIds.length
          ) {
            return pl;
          }
          const next = [...pl.trackIds];
          const [moved] = next.splice(fromIndex, 1);
          next.splice(toIndex, 0, moved);
          return { ...pl, trackIds: next };
        })
      );
    },
    []
  );

  // Navigation
  const navigateTo = useCallback(
    (
      view: AppView,
      params?: { albumId?: string; artistId?: string; playlistId?: string }
    ) => {
      setHistory((prev) => [
        ...prev.slice(-15),
        {
          view: activeView,
          albumId: selectedAlbumId,
          artistId: selectedArtistId,
          playlistId: selectedPlaylistId,
        },
      ]);
      setActiveView(view);
      setSelectedAlbumId(params?.albumId ?? null);
      setSelectedArtistId(params?.artistId ?? null);
      setSelectedPlaylistId(params?.playlistId ?? null);

      if (view !== 'home' && settings.visualMode !== 'normal') {
        setSettings((prev) => ({ ...prev, visualMode: 'normal' }));
      }
    },
    [
      activeView,
      selectedAlbumId,
      selectedArtistId,
      selectedPlaylistId,
      settings.visualMode,
    ]
  );

  const goBack = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) {
        setActiveView('home');
        setSelectedAlbumId(null);
        setSelectedArtistId(null);
        setSelectedPlaylistId(null);
        return prev;
      }
      const last = prev[prev.length - 1];
      setActiveView(last.view);
      setSelectedAlbumId(last.albumId);
      setSelectedArtistId(last.artistId);
      setSelectedPlaylistId(last.playlistId);
      return prev.slice(0, -1);
    });
  }, []);

  // Settings
  const updateSettings = useCallback((patch: Partial<VybeSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const setVisualMode = useCallback((visualMode: VisualMode) => {
    setSettings((prev) => ({ ...prev, visualMode }));
  }, []);

  const setVisibilityMode = useCallback((visibilityMode: VisibilityMode) => {
    setSettings((prev) => ({ ...prev, visibilityMode }));
    setAutoHidden(false);
    setManualHidden(visibilityMode === 'manual-immersive');
  }, []);

  // Configurable 3s / 5s Auto-hide timer & activity listeners
  const autoHideDelayMs =
    settings.visibilityMode === 'auto-3s'
      ? 3000
      : settings.visibilityMode === 'auto-5s'
        ? 5000
        : 0;

  useEffect(() => {
    if (autoHideDelayMs === 0) {
      setAutoHidden(false);
      return;
    }

    let timeoutId: number | null = null;

    const isInputFocused = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (el as HTMLElement).isContentEditable
      );
    };

    const scheduleHide = () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (menuInteracting || activeView === 'settings' || isInputFocused()) {
        setAutoHidden(false);
        return;
      }
      timeoutId = window.setTimeout(() => {
        if (!isInputFocused()) {
          setAutoHidden(true);
        }
      }, autoHideDelayMs);
    };

    const handleActivity = () => {
      setAutoHidden(false);
      scheduleHide();
    };

    scheduleHide();

    window.addEventListener('pointermove', handleActivity, { passive: true });
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('wheel', handleActivity, { passive: true });

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('pointermove', handleActivity);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('wheel', handleActivity);
    };
  }, [autoHideDelayMs, menuInteracting, activeView]);

  const revealControls = useCallback(() => {
    setAutoHidden(false);
    setManualHidden(false);
  }, []);

  const hideControlsManually = useCallback(() => {
    if (settings.visibilityMode === 'manual-immersive') {
      setManualHidden(true);
    }
  }, [settings.visibilityMode]);

  const isUiHidden =
    settings.visibilityMode === 'auto-3s' ||
    settings.visibilityMode === 'auto-5s'
      ? autoHidden
      : settings.visibilityMode === 'manual-immersive'
        ? manualHidden
        : false;

  const value: VybeContextValue = {
    tracks,
    albums,
    artists,
    getTrackById,
    getAlbumById,
    getArtistById,
    currentTrack,
    currentAlbum,
    queue,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    isMuted,
    isQueueOpen,
    setIsQueueOpen,
    togglePlay,
    playTrack,
    playAlbum,
    playPlaylist,
    nextTrack,
    prevTrack,
    seek,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    resetQueueToAlbum,
    readAudioBands,
    audioAnalyserAvailable,
    carouselIndex,
    setCarouselIndex,
    favorites,
    savedAlbums,
    playlists,
    isFavoriteTrack,
    toggleFavoriteTrack,
    isAlbumSaved,
    toggleSaveAlbum,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    activeView,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    searchQuery,
    setSearchQuery,
    canGoBack: history.length > 0 || activeView !== 'home',
    goBack,
    navigateTo,
    settings,
    updateSettings,
    setVisualMode,
    setVisibilityMode,
    activePalette,
    isUiHidden,
    revealControls,
    hideControlsManually,
    setMenuInteracting,
  };

  return <VybeContext.Provider value={value}>{children}</VybeContext.Provider>;
}

export function useVybe(): VybeContextValue {
  const ctx = useContext(VybeContext);
  if (!ctx) {
    throw new Error('useVybe must be used within a VybeProvider');
  }
  return ctx;
}
