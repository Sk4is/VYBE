import Hls from 'hls.js';
import {
  AlertCircle,
  Headphones,
  Loader2,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import type { PodcastVideoSource } from '../types/music';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_EPISODE_URI_RE = /^spotify:episode:([A-Za-z0-9]{15,30})$/;
const SPOTIFY_EMBED_URL_RE =
  /^https:\/\/open\.spotify\.com\/(?:embed\/)?episode\/([A-Za-z0-9]{15,30})/;

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  setPlaybackRate?: (rate: number) => void;
  setVolume?: (volume: number) => void;
  mute?: () => void;
  unMute?: () => void;
  destroy?: () => void;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      host?: string;
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number | undefined>;
      events?: {
        onReady?: (event: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (event: {
          data: number;
          target: YouTubePlayerInstance;
        }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState?: {
    ENDED?: number;
    PLAYING?: number;
    PAUSED?: number;
    BUFFERING?: number;
  };
}

interface SpotifyEmbedController {
  play?: () => void;
  pause?: () => void;
  resume?: () => void;
  togglePlay?: () => void;
  seek?: (seconds: number) => void;
  destroy?: () => void;
  addListener?: (
    event: string,
    cb: (payload: {
      data?: { position?: number; duration?: number; isPaused?: boolean };
    }) => void
  ) => void;
}

interface SpotifyIframeApi {
  createController: (
    element: HTMLElement,
    options: { width?: string; height?: string; uri: string },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
    __vybeSpotifyIframeApi?: SpotifyIframeApi;
  }
}

let youtubeApiPromise: Promise<YouTubeNamespace | null> | null = null;
function loadYouTubeIframeApi(): Promise<YouTubeNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise<YouTubeNamespace | null>((resolve) => {
    let settled = false;
    const finish = (yt: YouTubeNamespace | null) => {
      if (settled) return;
      settled = true;
      if (!yt) youtubeApiPromise = null;
      resolve(yt);
    };

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // Ignore chained handler errors
      }
      finish(window.YT ?? null);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => finish(null);
      document.head.appendChild(tag);
    }

    window.setTimeout(() => {
      finish(
        window.YT && typeof window.YT.Player === 'function' ? window.YT : null
      );
    }, 12_000);
  });

  return youtubeApiPromise;
}

let spotifyApiPromise: Promise<SpotifyIframeApi | null> | null = null;
function loadSpotifyIframeApi(): Promise<SpotifyIframeApi | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.__vybeSpotifyIframeApi) {
    return Promise.resolve(window.__vybeSpotifyIframeApi);
  }
  if (spotifyApiPromise) return spotifyApiPromise;

  spotifyApiPromise = new Promise<SpotifyIframeApi | null>((resolve) => {
    let settled = false;
    const finish = (api: SpotifyIframeApi | null) => {
      if (settled) return;
      settled = true;
      if (!api) spotifyApiPromise = null;
      resolve(api);
    };

    const prevReady = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (api: SpotifyIframeApi) => {
      window.__vybeSpotifyIframeApi = api;
      try {
        prevReady?.(api);
      } catch {
        // Ignore chained handler errors
      }
      finish(api);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://open.spotify.com/embed/iframe-api/v1"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://open.spotify.com/embed/iframe-api/v1';
      tag.async = true;
      tag.onerror = () => finish(null);
      document.head.appendChild(tag);
    }

    window.setTimeout(() => {
      finish(window.__vybeSpotifyIframeApi ?? null);
    }, 12_000);
  });

  return spotifyApiPromise;
}

function sanitizeDirectVideoUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return null;
}

function extractSafeYoutubeId(source: PodcastVideoSource | null): string | null {
  if (!source || source.type !== 'youtube') return null;
  const candidate = (source.videoId || '').trim();
  if (YOUTUBE_ID_RE.test(candidate)) return candidate;
  if (source.url) {
    try {
      const parsed = new URL(source.url);
      const v = parsed.searchParams.get('v')?.trim() || '';
      if (YOUTUBE_ID_RE.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const last = parts[parts.length - 1] || '';
      if (YOUTUBE_ID_RE.test(last)) return last;
    } catch {
      // Ignore
    }
  }
  return null;
}

function extractSafeSpotifyUri(
  source: PodcastVideoSource | null
): string | null {
  if (!source || source.type !== 'spotify-embed') return null;
  const rawUri = (source.spotifyEpisodeUri || source.spotifyUri || '').trim();
  if (SPOTIFY_EPISODE_URI_RE.test(rawUri)) return rawUri;
  const rawUrl = (source.embedUrl || source.url || '').trim();
  const match = rawUrl.match(SPOTIFY_EMBED_URL_RE);
  if (match && match[1]) {
    return `spotify:episode:${match[1]}`;
  }
  return null;
}

interface ExternalPlayerCallbacks {
  trackId: string;
  initialStartSec: number;
  registerController: ReturnType<
    typeof useVybe
  >['registerPodcastExternalController'];
  reportState: ReturnType<
    typeof useVybe
  >['reportExternalPodcastPlaybackState'];
  youtubeBlockedMsg: string;
  unavailableMsg: string;
}

function YouTubePodcastPlayer({
  videoId,
  trackId,
  initialStartSec,
  registerController,
  reportState,
  youtubeBlockedMsg,
  unavailableMsg,
}: ExternalPlayerCallbacks & { videoId: string }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const reportStateRef = useRef(reportState);
  reportStateRef.current = reportState;

  useEffect(() => {
    let cancelled = false;
    let player: YouTubePlayerInstance | null = null;
    let pollTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      registerController(null);
      try {
        player?.destroy?.();
      } catch {
        // Ignore teardown error
      }
      player = null;
    };

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !hostRef.current) {
        if (!cancelled && !YT) {
          reportStateRef.current({
            trackId,
            isPlaying: false,
            errorMessage: unavailableMsg,
          });
        }
        return;
      }

      const mount = document.createElement('div');
      mount.style.width = '100%';
      mount.style.height = '100%';
      hostRef.current.innerHTML = '';
      hostRef.current.appendChild(mount);

      try {
        player = new YT.Player(mount, {
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          videoId,
          playerVars: {
            autoplay: 1,
            playsinline: 1,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            start: initialStartSec > 0 ? initialStartSec : undefined,
            origin:
              typeof window !== 'undefined' ? window.location.origin : undefined,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              const p = ev.target;
              registerController({
                type: 'youtube',
                play: () => p.playVideo(),
                pause: () => p.pauseVideo(),
                seekTo: (sec) => p.seekTo(Math.max(0, sec), true),
                setPlaybackRate: (rate) => p.setPlaybackRate?.(rate),
                setVolume: (vol01) =>
                  p.setVolume?.(
                    Math.round(Math.max(0, Math.min(1, vol01)) * 100)
                  ),
                setMuted: (muted) => (muted ? p.mute?.() : p.unMute?.()),
              });
              try {
                if (initialStartSec > 1) {
                  p.seekTo(initialStartSec, true);
                }
                p.playVideo();
              } catch {
                // Ignore browser autoplay rejection
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const PLAYING = YT.PlayerState?.PLAYING ?? 1;
              const PAUSED = YT.PlayerState?.PAUSED ?? 2;
              const ENDED = YT.PlayerState?.ENDED ?? 0;
              const curTime = ev.target.getCurrentTime?.();
              const dur = ev.target.getDuration?.();

              if (ev.data === PLAYING) {
                reportStateRef.current({
                  trackId,
                  isPlaying: true,
                  currentTime: curTime,
                  duration: dur,
                });
              } else if (ev.data === PAUSED) {
                reportStateRef.current({
                  trackId,
                  isPlaying: false,
                  currentTime: curTime,
                  duration: dur,
                });
              } else if (ev.data === ENDED) {
                reportStateRef.current({
                  trackId,
                  isPlaying: false,
                  ended: true,
                });
              }
            },
            onError: (ev) => {
              if (cancelled) return;
              const code = Number(ev?.data);
              const msg =
                code === 101 || code === 150
                  ? youtubeBlockedMsg
                  : unavailableMsg;
              reportStateRef.current({
                trackId,
                isPlaying: false,
                errorMessage: msg,
              });
            },
          },
        });

        pollTimer = window.setInterval(() => {
          if (!player || cancelled) return;
          const st = player.getPlayerState?.();
          if (st === (YT.PlayerState?.PLAYING ?? 1)) {
            const cur = player.getCurrentTime?.();
            const dur = player.getDuration?.();
            if (typeof cur === 'number' && Number.isFinite(cur)) {
              reportStateRef.current({
                trackId,
                currentTime: cur,
                duration: dur,
              });
            }
          }
        }, 500);
      } catch {
        reportStateRef.current({
          trackId,
          isPlaying: false,
          errorMessage: unavailableMsg,
        });
      }
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [
    videoId,
    trackId,
    initialStartSec,
    registerController,
    youtubeBlockedMsg,
    unavailableMsg,
  ]);

  return <div ref={hostRef} className="w-full h-full bg-black" />;
}

function SpotifyPodcastPlayer({
  spotifyUri,
  trackId,
  initialStartSec,
  registerController,
  reportState,
  unavailableMsg,
}: Omit<ExternalPlayerCallbacks, 'youtubeBlockedMsg'> & {
  spotifyUri: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const reportStateRef = useRef(reportState);
  reportStateRef.current = reportState;

  useEffect(() => {
    let cancelled = false;
    let ctrl: SpotifyEmbedController | null = null;
    let isPausedState = true;

    void loadSpotifyIframeApi().then((IFrameAPI) => {
      if (cancelled || !IFrameAPI || !hostRef.current) {
        if (!cancelled && !IFrameAPI) {
          reportStateRef.current({
            trackId,
            isPlaying: false,
            errorMessage: unavailableMsg,
          });
        }
        return;
      }

      const mount = document.createElement('div');
      mount.style.width = '100%';
      mount.style.height = '100%';
      hostRef.current.innerHTML = '';
      hostRef.current.appendChild(mount);

      try {
        IFrameAPI.createController(
          mount,
          {
            width: '100%',
            height: '100%',
            uri: spotifyUri,
          },
          (embedController) => {
            if (cancelled) {
              embedController.destroy?.();
              return;
            }
            ctrl = embedController;
            registerController({
              type: 'spotify-embed',
              play: () => {
                if (typeof embedController.play === 'function') {
                  embedController.play();
                } else if (typeof embedController.resume === 'function') {
                  embedController.resume();
                } else if (isPausedState) {
                  embedController.togglePlay?.();
                }
              },
              pause: () => {
                if (typeof embedController.pause === 'function') {
                  embedController.pause();
                } else if (!isPausedState) {
                  embedController.togglePlay?.();
                }
              },
              seekTo: (sec) => {
                embedController.seek?.(Math.max(0, Math.floor(sec)));
              },
            });

            embedController.addListener?.('ready', () => {
              if (cancelled) return;
              if (initialStartSec > 1) {
                embedController.seek?.(initialStartSec);
              }
              try {
                if (typeof embedController.play === 'function') {
                  embedController.play();
                } else {
                  embedController.togglePlay?.();
                }
              } catch {
                // Ignore browser autoplay policy
              }
            });

            embedController.addListener?.('playback_started', () => {
              if (cancelled) return;
              isPausedState = false;
              reportStateRef.current({
                trackId,
                isPlaying: true,
              });
            });

            embedController.addListener?.('playback_update', (payload) => {
              if (cancelled) return;
              const d = payload?.data;
              if (!d) return;
              isPausedState = Boolean(d.isPaused);
              reportStateRef.current({
                trackId,
                isPlaying: !d.isPaused,
                currentTime:
                  typeof d.position === 'number' && Number.isFinite(d.position)
                    ? d.position / 1000
                    : undefined,
                duration:
                  typeof d.duration === 'number' &&
                  Number.isFinite(d.duration) &&
                  d.duration > 0
                    ? d.duration / 1000
                    : undefined,
              });
            });
          }
        );
      } catch {
        reportStateRef.current({
          trackId,
          isPlaying: false,
          errorMessage: unavailableMsg,
        });
      }
    });

    return () => {
      cancelled = true;
      registerController(null);
      try {
        ctrl?.destroy?.();
      } catch {
        // Ignore teardown error
      }
      ctrl = null;
    };
  }, [
    spotifyUri,
    trackId,
    initialStartSec,
    registerController,
    unavailableMsg,
  ]);

  return <div ref={hostRef} className="w-full h-full bg-black" />;
}

export function PodcastVideoStage() {
  const {
    currentTrack,
    podcastMediaMode,
    setPodcastMediaMode,
    podcastVideoResolution,
    podcastVideoResolving,
    podcastVideoError,
    availablePodcastVideoSources,
    activePodcastVideoSource,
    selectPodcastVideoSource,
    resolveVideoForCurrentPodcast,
    registerPodcastVideoElement,
    registerPodcastExternalController,
    reportExternalPodcastPlaybackState,
    getPlaybackTimingSnapshot,
    navigateTo,
    isMobileViewport,
  } = useVybe();
  const { t } = useTranslation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoNodeRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [compactDock, setCompactDock] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [localMediaError, setLocalMediaError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const isActive = Boolean(
    currentTrack?.sourceType === 'podcast' && podcastMediaMode === 'video'
  );

  const safeDirectUrl = useMemo(() => {
    if (
      !activePodcastVideoSource ||
      (activePodcastVideoSource.type !== 'rss-mp4' &&
        activePodcastVideoSource.type !== 'rss-mov' &&
        activePodcastVideoSource.type !== 'rss-hls')
    ) {
      return null;
    }
    return sanitizeDirectVideoUrl(activePodcastVideoSource.url);
  }, [activePodcastVideoSource]);

  const safeYoutubeId = useMemo(
    () => extractSafeYoutubeId(activePodcastVideoSource),
    [activePodcastVideoSource]
  );

  const safeSpotifyUri = useMemo(
    () => extractSafeSpotifyUri(activePodcastVideoSource),
    [activePodcastVideoSource]
  );

  const isHlsSource = useMemo(() => {
    if (!safeDirectUrl || !activePodcastVideoSource) return false;
    return (
      activePodcastVideoSource.type === 'rss-hls' ||
      /\.m3u8(?:$|\?)/i.test(safeDirectUrl)
    );
  }, [safeDirectUrl, activePodcastVideoSource]);

  const initialExternalStartSec = useMemo(() => {
    if (!isActive || (!safeYoutubeId && !safeSpotifyUri)) return 0;
    const snap = getPlaybackTimingSnapshot();
    return Math.max(0, Math.floor(snap.currentTime || 0));
  }, [
    isActive,
    safeYoutubeId,
    safeSpotifyUri,
    currentTrack?.id,
    activePodcastVideoSource?.id,
    getPlaybackTimingSnapshot,
  ]);

  useEffect(() => {
    setLocalMediaError(null);
    setPickerOpen(false);
  }, [currentTrack?.id, podcastMediaMode, activePodcastVideoSource?.id]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    setPipSupported(
      Boolean(
        'pictureInPictureEnabled' in document &&
          document.pictureInPictureEnabled
      )
    );
  }, []);

  // Attach HLS or native RSS <video> stream cleanly
  useEffect(() => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore
      }
      hlsRef.current = null;
    }

    const videoEl = videoNodeRef.current;
    if (!isActive || !safeDirectUrl || !videoEl) {
      registerPodcastVideoElement(null);
      return;
    }

    registerPodcastVideoElement(videoEl);

    if (isHlsSource && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      hlsRef.current = hls;
      hls.loadSource(safeDirectUrl);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setLocalMediaError(t('podcast.noVideoAvailableBody'));
        }
      });
    } else {
      if (videoEl.src !== safeDirectUrl) {
        videoEl.src = safeDirectUrl;
      }
    }

    return () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // Ignore
        }
        hlsRef.current = null;
      }
      registerPodcastVideoElement(null);
    };
  }, [isActive, safeDirectUrl, isHlsSource, registerPodcastVideoElement, t]);

  // Escape switches video overlay back to audio-only mode cleanly
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPodcastMediaMode('audio');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, setPodcastMediaMode]);

  if (!isActive || !currentTrack) return null;

  const youtubeCandidates = podcastVideoResolution?.youtubeCandidates ?? [];
  const mustChooseCandidate = Boolean(
    podcastVideoResolution?.episodeId === currentTrack.id &&
      podcastVideoResolution.selectionRequired &&
      !activePodcastVideoSource &&
      youtubeCandidates.length > 0
  );
  const showCandidatePicker = mustChooseCandidate || pickerOpen;
  const activeError =
    localMediaError ||
    (!activePodcastVideoSource ? podcastVideoError : podcastVideoError) ||
    null;

  const handleTogglePiP = async () => {
    const el = videoNodeRef.current;
    if (!el || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement === el) {
        await document.exitPictureInPicture();
      } else if (typeof el.requestPictureInPicture === 'function') {
        await el.requestPictureInPicture();
      }
    } catch {
      // Non-fatal browser restriction
    }
  };

  const handleFullscreen = async () => {
    const target = videoNodeRef.current || containerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleOpenShow = () => {
    setCompactDock(true);
    navigateTo('podcast', {
      podcastId: currentTrack.podcastId || currentTrack.albumId || undefined,
      podcastFeedUrl: currentTrack.feedUrl || undefined,
    });
  };

  const getSourceLabel = (src: PodcastVideoSource) => {
    if (src.type === 'youtube') return t('podcast.sourceYoutube');
    if (src.type === 'spotify-embed') return t('podcast.sourceSpotify');
    return t('podcast.sourceRss');
  };

  return (
    <div
      ref={containerRef}
      data-testid="podcast-video-stage"
      data-no-immersive="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={
        compactDock
          ? `fixed ${
              isMobileViewport
                ? 'bottom-[96px] right-3 w-[min(320px,calc(100vw-24px))]'
                : 'bottom-[116px] right-5 w-[400px]'
            } z-[180] rounded-2xl vybe-glass-strong border border-white/20 shadow-2xl overflow-hidden pointer-events-auto`
          : 'fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 top-[max(68px,calc(env(safe-area-inset-top,0px)+64px))] sm:w-[min(920px,calc(100vw-48px))] z-[180] rounded-3xl vybe-glass-strong border border-white/20 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden pointer-events-auto'
      }
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-black/55 border-b border-white/10">
        <button
          type="button"
          onClick={handleOpenShow}
          className="flex items-center gap-2 min-w-0 text-left hover:opacity-90 transition-opacity"
        >
          <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-amber-300">
            <Radio className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {currentTrack.title}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {currentTrack.podcastTitle || currentTrack.artistName}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {youtubeCandidates.length > 1 && !mustChooseCandidate && (
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-100 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              <span className="hidden md:inline">
                {t('podcast.chooseVideoMatch')}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="podcast-video-switch-audio"
            onClick={() => setPodcastMediaMode('audio')}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/12 hover:bg-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('podcast.switchToAudio')}</span>
            <span className="sm:hidden">{t('podcast.modeAudio')}</span>
          </button>

          {safeDirectUrl && pipSupported && (
            <button
              type="button"
              onClick={() => void handleTogglePiP()}
              aria-label={t('podcast.videoPiP')}
              title={t('podcast.videoPiP')}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleFullscreen()}
            aria-label={t('podcast.videoFullscreen')}
            title={t('podcast.videoFullscreen')}
            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setCompactDock((d) => !d)}
            aria-label={
              compactDock ? t('podcast.videoFullscreen') : t('common.minimize')
            }
            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
          >
            {compactDock ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            data-testid="podcast-video-close-btn"
            onClick={() => setPodcastMediaMode('audio')}
            aria-label={t('common.close')}
            className="min-w-[34px] min-h-[34px] rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-Source Switcher Strip (only shown when multiple playable video sources exist) */}
      {availablePodcastVideoSources.length > 1 && (
        <div
          data-testid="podcast-video-source-switcher"
          className="flex items-center gap-1.5 px-3.5 py-2 bg-black/40 border-b border-white/10 overflow-x-auto no-scrollbar"
        >
          <span className="text-[11px] font-medium text-zinc-400 mr-1 shrink-0">
            {t('podcast.chooseVideoSource')}:
          </span>
          {availablePodcastVideoSources.map((src) => {
            const active = activePodcastVideoSource?.id === src.id;
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  selectPodcastVideoSource(src.id);
                }}
                aria-pressed={active}
                className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-zinc-950'
                    : 'bg-white/[0.08] text-zinc-200 hover:bg-white/15 hover:text-white'
                }`}
              >
                {src.label || getSourceLabel(src)}
              </button>
            );
          })}
        </div>
      )}

      {/* Primary Video Viewport */}
      <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
        {podcastVideoResolving && !activePodcastVideoSource && !mustChooseCandidate ? (
          <div
            data-testid="podcast-video-resolving"
            className="flex flex-col items-center justify-center gap-3 px-6 text-center"
          >
            <Loader2 className="w-7 h-7 text-white animate-spin" />
            <p className="text-xs font-medium text-zinc-200">
              {t('podcast.resolvingVideo')}
            </p>
          </div>
        ) : showCandidatePicker && youtubeCandidates.length > 0 ? (
          <div
            data-testid="podcast-video-candidate-picker"
            className="w-full h-full overflow-y-auto vybe-scroll p-4 sm:p-5 bg-zinc-950/95 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-semibold text-white">
                {t('podcast.chooseVideoMatch')}
              </p>
              {pickerOpen && !mustChooseCandidate && (
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  {t('common.close')}
                </button>
              )}
            </div>
            <div className="space-y-2">
              {youtubeCandidates.map((cand) => {
                const selected = activePodcastVideoSource?.id === cand.id;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    data-testid={`podcast-video-candidate-${cand.videoId || cand.id}`}
                    onClick={() => {
                      setPickerOpen(false);
                      selectPodcastVideoSource(cand.id);
                    }}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'bg-white/15 border-white/35'
                        : 'bg-white/[0.05] border-white/10 hover:bg-white/[0.11]'
                    }`}
                  >
                    <div className="w-24 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center relative">
                      {cand.thumbnail ? (
                        <img
                          src={cand.thumbnail}
                          alt={cand.title || currentTrack.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Video className="w-5 h-5 text-zinc-400" />
                      )}
                      <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                        <Play className="w-4 h-4 text-white fill-white" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs sm:text-sm font-medium text-white line-clamp-2">
                        {cand.title || currentTrack.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                        {[
                          cand.channelTitle,
                          cand.durationSec && cand.durationSec > 0
                            ? formatTime(cand.durationSec)
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : safeDirectUrl ? (
          <>
            <video
              key={`${currentTrack.id}-${safeDirectUrl}`}
              ref={videoNodeRef}
              poster={currentTrack.artwork || undefined}
              controls
              playsInline
              autoPlay
              onError={() => {
                const isMov =
                  activePodcastVideoSource?.type === 'rss-mov' ||
                  /\.mov(?:$|\?)/i.test(safeDirectUrl);
                setLocalMediaError(
                  isMov
                    ? t('podcast.videoMovUnsupported')
                    : t('podcast.noVideoAvailableBody')
                );
              }}
              className="w-full h-full object-contain bg-black"
            />
            {localMediaError && (
              <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="w-7 h-7 text-amber-300" />
                <p className="text-xs sm:text-sm text-zinc-200 max-w-md">
                  {localMediaError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {availablePodcastVideoSources
                    .filter((s) => s.id !== activePodcastVideoSource?.id)
                    .slice(0, 2)
                    .map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => selectPodcastVideoSource(alt.id)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
                      >
                        {getSourceLabel(alt)}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setPodcastMediaMode('audio')}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold"
                  >
                    {t('podcast.switchToAudio')}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : safeYoutubeId ? (
          <>
            <YouTubePodcastPlayer
              key={`${currentTrack.id}-${safeYoutubeId}`}
              videoId={safeYoutubeId}
              trackId={currentTrack.id}
              initialStartSec={initialExternalStartSec}
              registerController={registerPodcastExternalController}
              reportState={reportExternalPodcastPlaybackState}
              youtubeBlockedMsg={t('podcast.youtubeEmbedBlocked')}
              unavailableMsg={t('podcast.noVideoAvailableBody')}
            />
            {activeError && (
              <div className="absolute inset-x-3 bottom-3 rounded-xl bg-black/85 border border-amber-400/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-100">
                <span className="truncate">{activeError}</span>
                <button
                  type="button"
                  onClick={() => setPodcastMediaMode('audio')}
                  className="px-2.5 py-1 rounded-lg bg-white text-zinc-950 font-semibold shrink-0"
                >
                  {t('podcast.switchToAudio')}
                </button>
              </div>
            )}
          </>
        ) : safeSpotifyUri ? (
          <>
            <SpotifyPodcastPlayer
              key={`${currentTrack.id}-${safeSpotifyUri}`}
              spotifyUri={safeSpotifyUri}
              trackId={currentTrack.id}
              initialStartSec={initialExternalStartSec}
              registerController={registerPodcastExternalController}
              reportState={reportExternalPodcastPlaybackState}
              unavailableMsg={t('podcast.noVideoAvailableBody')}
            />
            {activeError && (
              <div className="absolute inset-x-3 bottom-3 rounded-xl bg-black/85 border border-amber-400/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-100">
                <span className="truncate">{activeError}</span>
                <button
                  type="button"
                  onClick={() => setPodcastMediaMode('audio')}
                  className="px-2.5 py-1 rounded-lg bg-white text-zinc-950 font-semibold shrink-0"
                >
                  {t('podcast.switchToAudio')}
                </button>
              </div>
            )}
          </>
        ) : (
          <div
            data-testid="podcast-video-unavailable"
            className="flex flex-col items-center justify-center gap-3 px-6 py-8 text-center max-w-md"
          >
            <AlertCircle className="w-8 h-8 text-amber-300" />
            <p className="text-sm font-semibold text-white">
              {t('podcast.noVideoAvailableTitle')}
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {activeError ||
                podcastVideoResolution?.notice ||
                t('podcast.noVideoAvailableBody')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void resolveVideoForCurrentPodcast(currentTrack)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('common.retry')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPodcastMediaMode('audio')}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>{t('podcast.switchToAudio')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
