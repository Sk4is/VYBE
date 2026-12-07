import {
  BookmarkPlus,
  Clapperboard,
  Disc3,
  Flame,
  Focus,
  Heart,
  Loader2,
  MoonStar,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Star,
  Sun,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Waves,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { TranslationKey } from '../i18n/translations';
import { useTranslation } from '../i18n/useTranslation';
import { startSpotifyAuthPopup } from '../services/spotifyProvider';
import {
  MoodAtmosphereOverride,
  MoodGenerateResponse,
  MoodId,
  MoodPreferencesState,
  MoodTrackCandidate,
  RankedMoodTrack,
  Track,
} from '../types/music';
import { SongRowContextMenu } from './SongRowContextMenu';

interface MoodMeta {
  id: MoodId;
  accentHex: string;
  secondaryHex: string;
  motionSpeed: number;
  glowBoost: number;
  icon: typeof Waves;
}

const MOOD_LIST: MoodMeta[] = [
  {
    id: 'chill',
    accentHex: '#38BDF8',
    secondaryHex: '#4A3BD1',
    motionSpeed: 0.78,
    glowBoost: 0.9,
    icon: Waves,
  },
  {
    id: 'hype',
    accentHex: '#F97316',
    secondaryHex: '#EC4899',
    motionSpeed: 1.32,
    glowBoost: 1.25,
    icon: Flame,
  },
  {
    id: 'sad',
    accentHex: '#64748B',
    secondaryHex: '#3B82F6',
    motionSpeed: 0.65,
    glowBoost: 0.75,
    icon: MoonStar,
  },
  {
    id: 'night-drive',
    accentHex: '#6366F1',
    secondaryHex: '#0EA5E9',
    motionSpeed: 1.08,
    glowBoost: 1.12,
    icon: Sparkles,
  },
  {
    id: 'focus',
    accentHex: '#10B981',
    secondaryHex: '#0F766E',
    motionSpeed: 0.72,
    glowBoost: 0.85,
    icon: Focus,
  },
  {
    id: 'dreamy',
    accentHex: '#A855F7',
    secondaryHex: '#EC4899',
    motionSpeed: 0.86,
    glowBoost: 1.15,
    icon: Sun,
  },
  {
    id: 'energetic',
    accentHex: '#EF4444',
    secondaryHex: '#F59E0B',
    motionSpeed: 1.4,
    glowBoost: 1.25,
    icon: Zap,
  },
  {
    id: 'nostalgic',
    accentHex: '#F59E0B',
    secondaryHex: '#B45309',
    motionSpeed: 0.85,
    glowBoost: 1.0,
    icon: Disc3,
  },
  {
    id: 'romantic',
    accentHex: '#F43F5E',
    secondaryHex: '#8B5CF6',
    motionSpeed: 0.8,
    glowBoost: 1.08,
    icon: Heart,
  },
];

function formatDuration(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function candidateToTrack(c: MoodTrackCandidate): Track {
  return {
    id: c.id,
    sourceType: c.sourceType === 'local' ? 'local' : 'spotify',
    spotifyId: c.spotifyId,
    spotifyUri: c.spotifyUri,
    isPlayable: c.isPlayable !== false,
    externalUrl: c.externalUrl || null,
    title: c.title,
    artistId: c.artistId || '',
    artistName: c.artistName,
    albumId: c.albumId || '',
    albumTitle: c.albumTitle || c.title,
    trackNumber: 1,
    duration: Number.isFinite(c.duration) ? c.duration : 180,
    artwork: c.artwork || '',
    genre: (c.genres && c.genres[0]) || '',
    sourceLabel: c.sourceLabel || 'VYBE Mood Engine',
    lyrics: null,
  };
}

interface MoodEnginePanelProps {
  compactRoomPicker?: boolean;
  onAddTrackToRoom?: (track: Track, moodId: MoodId) => Promise<void> | void;
}

export function MoodEnginePanel({
  compactRoomPicker = false,
  onAddTrackToRoom,
}: MoodEnginePanelProps) {
  const {
    spotifyStatus,
    refreshSpotifyStatus,
    playTrackList,
    addTracksToQueue,
    toggleFavoriteTrack,
    isFavoriteTrack,
    createPlaylist,
    addTracksToPlaylist,
    registerTracks,
    showQueueNotice,
    setActiveMoodAtmosphere,
    openMoodInCinema,
    currentTrack,
    isPlaying,
  } = useVybe();
  const { t } = useTranslation();

  const [prefs, setPrefs] = useState<MoodPreferencesState>({
    favoriteMoods: [],
    recentMoods: [],
    selectedMood: null,
    feedback: [],
  });
  const [selectedMood, setSelectedMood] = useState<MoodId>('chill');
  const [mix, setMix] = useState<MoodGenerateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingTrackId, setAddingTrackId] = useState<string | null>(null);

  const selectedMeta = useMemo(
    () => MOOD_LIST.find((m) => m.id === selectedMood) || MOOD_LIST[0],
    [selectedMood]
  );

  const atmosphereOverride: MoodAtmosphereOverride = useMemo(
    () => ({
      moodId: selectedMeta.id,
      accentHex: mix?.accentHex || selectedMeta.accentHex,
      secondaryHex: mix?.secondaryHex || selectedMeta.secondaryHex,
      motionSpeed: selectedMeta.motionSpeed,
      glowBoost: selectedMeta.glowBoost,
    }),
    [selectedMeta, mix?.accentHex, mix?.secondaryHex]
  );

  const fetchPreferences = useCallback(async () => {
    try {
      const res = await fetch('/api/moods/preferences', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as MoodPreferencesState;
      setPrefs(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  const generateMoodMix = useCallback(
    async (
      moodId: MoodId,
      options?: { refresh?: boolean; recordRecent?: boolean }
    ) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ mood: moodId });
        if (options?.refresh) params.set('refresh', '1');
        if (options?.recordRecent !== false) params.set('recordRecent', '1');

        const res = await fetch(`/api/moods/generate?${params.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as MoodGenerateResponse;
        setMix(data);
        const mappedTracks = data.items.map((item) =>
          candidateToTrack(item.track)
        );
        if (mappedTracks.length > 0) {
          registerTracks(mappedTracks, false);
        }
        const meta = MOOD_LIST.find((m) => m.id === moodId) || MOOD_LIST[0];
        if (!compactRoomPicker) {
          setActiveMoodAtmosphere({
            moodId,
            accentHex: data.accentHex || meta.accentHex,
            secondaryHex: data.secondaryHex || meta.secondaryHex,
            motionSpeed: meta.motionSpeed,
            glowBoost: meta.glowBoost,
          });
        }
        if (options?.recordRecent !== false) {
          setPrefs((prev) => ({
            ...prev,
            selectedMood: moodId,
            recentMoods: [
              moodId,
              ...prev.recentMoods.filter((m) => m !== moodId),
            ].slice(0, 6),
          }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('discover.errorTitle'));
      } finally {
        setLoading(false);
      }
    },
    [compactRoomPicker, registerTracks, setActiveMoodAtmosphere, t]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await fetchPreferences();
      if (cancelled) return;
      const initialMood = loaded?.selectedMood || 'chill';
      setSelectedMood(initialMood);
      await generateMoodMix(initialMood, { recordRecent: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchPreferences, generateMoodMix]);

  const handleSelectMood = (moodId: MoodId) => {
    setSelectedMood(moodId);
    void generateMoodMix(moodId, { recordRecent: true });
  };

  const handleTogglePin = async (moodId: MoodId) => {
    const exists = prefs.favoriteMoods.includes(moodId);
    const nextFavs = exists
      ? prefs.favoriteMoods.filter((m) => m !== moodId)
      : [moodId, ...prefs.favoriteMoods].slice(0, 6);
    setPrefs((prev) => ({ ...prev, favoriteMoods: nextFavs }));
    try {
      await fetch('/api/moods/preferences', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ favoriteMoods: nextFavs }),
      });
    } catch {
      // Ignore transient failure
    }
  };

  const handleTrackFeedback = async (
    item: RankedMoodTrack,
    nextVote: 1 | -1 | 0,
    tagExplicit?: boolean
  ) => {
    const trackId = item.track.id;
    const isTagged = tagExplicit ?? item.userTagged;
    setMix((prev) => {
      if (!prev) return prev;
      if (nextVote === -1) {
        return {
          ...prev,
          items: prev.items.filter((x) => x.track.id !== trackId),
        };
      }
      return {
        ...prev,
        items: prev.items.map((x) =>
          x.track.id === trackId
            ? { ...x, userVote: nextVote, userTagged: isTagged }
            : x
        ),
      };
    });

    try {
      await fetch('/api/moods/feedback', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          trackId,
          moodId: selectedMood,
          vote: nextVote,
          tagExplicit: isTagged,
          track: item.track,
        }),
      });
    } catch {
      // Non-fatal
    }
  };

  const playableTracks = useMemo(
    () => (mix?.items || []).map((item) => candidateToTrack(item.track)),
    [mix?.items]
  );

  const moodTitle = t(`moods.${selectedMood}.name` as TranslationKey);

  const handleSaveAsPlaylist = () => {
    if (playableTracks.length === 0) return;
    const plName = `VYBE · ${moodTitle}`;
    const created = createPlaylist(
      plName,
      t(`moods.${selectedMood}.desc`),
      playableTracks[0],
      playableTracks[0]?.artwork || null
    );
    if (playableTracks.length > 1) {
      addTracksToPlaylist(created.id, playableTracks.slice(1));
    }
    showQueueNotice(
      'success',
      t('moods.savedPlaylistNotice', { name: plName })
    );
  };

  const handleOpenInCinema = () => {
    openMoodInCinema(
      atmosphereOverride,
      playableTracks,
      `VYBE Mood · ${moodTitle}`
    );
  };

  const handleConnectSpotify = async () => {
    const res = await startSpotifyAuthPopup();
    if (res.ok) {
      await refreshSpotifyStatus();
      void generateMoodMix(selectedMood, { refresh: true, recordRecent: false });
    }
  };

  return (
    <div className={compactRoomPicker ? 'space-y-4' : 'space-y-6'}>
      {!compactRoomPicker && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F8F7FF]">
              {t('moods.title')}
            </h2>
            <p className="text-xs sm:text-sm text-[#B9AEFF]/75 max-w-2xl">
              {t('moods.subtitle')}
            </p>
          </div>
          {!spotifyStatus?.authenticated && (
            <button
              type="button"
              onClick={() => void handleConnectSpotify()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center gap-2 transition-colors"
            >
              <Music2 className="w-4 h-4" />
              <span>{t('discover.connectCta')}</span>
            </button>
          )}
        </div>
      )}

      {/* Pinned & Recent Moods Quick Row */}
      {!compactRoomPicker &&
        (prefs.favoriteMoods.length > 0 || prefs.recentMoods.length > 0) && (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {prefs.favoriteMoods.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400 mr-1">
                  {t('moods.favoritesLabel')}:
                </span>
                {prefs.favoriteMoods.map((mId) => (
                  <button
                    key={`fav-${mId}`}
                    type="button"
                    onClick={() => handleSelectMood(mId)}
                    className={`min-h-[32px] px-3 py-1 rounded-xl border text-xs font-medium transition-colors ${
                      selectedMood === mId
                        ? 'bg-[#4A3BD1]/35 border-[#7969F5]/60 text-white'
                        : 'vybe-glass-subtle border-white/10 text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    {t(`moods.${mId}.name`)}
                  </button>
                ))}
              </div>
            )}
            {prefs.recentMoods.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400 mr-1">
                  {t('moods.recentLabel')}:
                </span>
                {prefs.recentMoods.slice(0, 4).map((mId) => (
                  <button
                    key={`rec-${mId}`}
                    type="button"
                    onClick={() => handleSelectMood(mId)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-xs transition-colors ${
                      selectedMood === mId
                        ? 'bg-white/15 border-white/30 text-white'
                        : 'bg-white/[0.04] border-white/8 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {t(`moods.${mId}.name`)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

      {/* 9 Mood Selector Grid */}
      <div
        className={
          compactRoomPicker
            ? 'flex items-center gap-2 overflow-x-auto pb-1 vybe-scroll'
            : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
        }
      >
        {MOOD_LIST.map((mood) => {
          const Icon = mood.icon;
          const active = selectedMood === mood.id;
          const pinned = prefs.favoriteMoods.includes(mood.id);

          if (compactRoomPicker) {
            return (
              <button
                key={mood.id}
                type="button"
                onClick={() => handleSelectMood(mood.id)}
                style={
                  active
                    ? {
                        borderColor: mood.accentHex,
                        backgroundColor: `${mood.accentHex}24`,
                      }
                    : undefined
                }
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border shrink-0 flex items-center gap-2 text-xs font-medium transition-all ${
                  active
                    ? 'text-white shadow-sm'
                    : 'vybe-glass-subtle border-white/10 text-zinc-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: mood.accentHex }}
                />
                <span>{t(`moods.${mood.id}.name`)}</span>
              </button>
            );
          }

          return (
            <div
              key={mood.id}
              role="button"
              tabIndex={0}
              onClick={() => handleSelectMood(mood.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectMood(mood.id);
                }
              }}
              style={{
                background: active
                  ? `linear-gradient(135deg, ${mood.accentHex}2a 0%, ${mood.secondaryHex}24 100%)`
                  : `linear-gradient(135deg, ${mood.accentHex}10 0%, rgba(16,14,24,0.6) 100%)`,
                borderColor: active
                  ? `${mood.accentHex}88`
                  : 'rgba(255,255,255,0.1)',
              }}
              className="group relative rounded-2xl border p-4 cursor-pointer transition-all hover:border-white/25 flex items-start gap-3.5"
            >
              <div
                style={{
                  backgroundColor: `${mood.accentHex}22`,
                  borderColor: `${mood.accentHex}44`,
                }}
                className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
              >
                <Icon className="w-5 h-5" style={{ color: mood.accentHex }} />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <p className="font-display text-sm font-semibold text-white truncate">
                  {t(`moods.${mood.id}.name`)}
                </p>
                <p className="text-xs text-zinc-300/80 line-clamp-2 mt-0.5 leading-relaxed">
                  {t(`moods.${mood.id}.desc`)}
                </p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleTogglePin(mood.id);
                }}
                aria-label={pinned ? t('moods.unpinMood') : t('moods.pinMood')}
                title={pinned ? t('moods.unpinMood') : t('moods.pinMood')}
                className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-white/12 text-zinc-400 hover:text-white transition-colors"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    pinned ? 'fill-amber-300 text-amber-300' : ''
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* Selected Mood Mix Panel */}
      <section
        style={{
          borderColor: `${selectedMeta.accentHex}38`,
        }}
        className="rounded-3xl vybe-glass-subtle border p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-2.5 h-8 rounded-full shrink-0"
              style={{
                background: `linear-gradient(to bottom, ${selectedMeta.accentHex}, ${selectedMeta.secondaryHex})`,
              }}
            />
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {moodTitle}
              </h3>
              <p className="text-xs text-zinc-400 truncate">
                {t(`moods.${selectedMood}.desc`)}
              </p>
            </div>
          </div>

          {!compactRoomPicker && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  playableTracks.length > 0 &&
                  playTrackList(
                    playableTracks,
                    0,
                    false,
                    `VYBE Mood · ${moodTitle}`
                  )
                }
                disabled={playableTracks.length === 0}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-45 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('common.playAll')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  playableTracks.length > 0 &&
                  playTrackList(
                    playableTracks,
                    0,
                    true,
                    `VYBE Mood · ${moodTitle}`
                  )
                }
                disabled={playableTracks.length === 0}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-45 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{t('common.shuffle')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  playableTracks.length > 0 &&
                  void addTracksToQueue(playableTracks)
                }
                disabled={playableTracks.length === 0}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-45 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('common.addToQueue')}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveAsPlaylist}
                disabled={playableTracks.length === 0}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-45 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{t('moods.savePlaylist')}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenInCinema}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-white/20 bg-white/[0.12] hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
              >
                <Clapperboard className="w-3.5 h-3.5" />
                <span>{t('moods.openCinema')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void generateMoodMix(selectedMood, {
                    refresh: true,
                    recordRecent: false,
                  })
                }
                disabled={loading}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span>{t('moods.refreshMix')}</span>
              </button>
            </div>
          )}
        </div>

        {loading && !mix && (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
            <Loader2 className="w-5 h-5 animate-spin text-[#B9AEFF]" />
            <span>{t('common.loading')}</span>
          </div>
        )}

        {error && (
          <p className="text-xs text-rose-300 py-4 text-center">{error}</p>
        )}

        {!loading && mix && mix.items.length === 0 && (
          <div className="py-8 text-center space-y-2">
            <Disc3 className="w-7 h-7 text-zinc-500 mx-auto" />
            <p className="text-xs text-zinc-300 max-w-md mx-auto">
              {t('moods.emptyMix')}
            </p>
          </div>
        )}

        {mix && mix.items.length > 0 && (
          <div
            className={
              compactRoomPicker
                ? 'space-y-1.5 max-h-72 overflow-y-auto vybe-scroll pr-1'
                : 'grid grid-cols-1 md:grid-cols-2 gap-2'
            }
          >
            {mix.items
              .slice(0, compactRoomPicker ? 12 : 24)
              .map((item, idx) => {
                const track = candidateToTrack(item.track);
                const active = currentTrack?.id === track.id;
                const fav = isFavoriteTrack(track.id);
                const topReasons = item.reasons.slice(0, 2);

                return (
                  <div
                    key={track.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (compactRoomPicker && onAddTrackToRoom) return;
                      playTrackList(
                        playableTracks,
                        idx,
                        false,
                        `VYBE Mood · ${moodTitle}`
                      );
                    }}
                    onKeyDown={(e) => {
                      if (
                        (e.key === 'Enter' || e.key === ' ') &&
                        !compactRoomPicker
                      ) {
                        e.preventDefault();
                        playTrackList(
                          playableTracks,
                          idx,
                          false,
                          `VYBE Mood · ${moodTitle}`
                        );
                      }
                    }}
                    className={`group flex items-center gap-3 p-2.5 rounded-2xl border transition-colors ${
                      compactRoomPicker ? '' : 'cursor-pointer'
                    } ${
                      active
                        ? 'bg-[#4A3BD1]/22 border-[#7969F5]/45'
                        : 'bg-white/[0.03] border-white/8 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                      {track.artwork ? (
                        <img
                          src={track.artwork}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc3 className="w-4 h-4 text-zinc-500" />
                        </div>
                      )}
                      {!compactRoomPicker && (
                        <div
                          className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                            active && isPlaying
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <Play className="w-4 h-4 text-white fill-current" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs sm:text-sm font-medium truncate ${
                          active ? 'text-[#B9AEFF]' : 'text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {track.artistName}
                        {track.albumTitle ? ` · ${track.albumTitle}` : ''}
                      </p>
                      {topReasons.length > 0 && !compactRoomPicker && (
                        <p className="text-[10px] text-[#B9AEFF]/80 truncate mt-0.5">
                          {topReasons
                            .map((r) => t(`moods.reason.${r}` as TranslationKey))
                            .join(' · ')}
                        </p>
                      )}
                    </div>

                    {compactRoomPicker && onAddTrackToRoom ? (
                      <button
                        type="button"
                        disabled={addingTrackId === track.id}
                        onClick={async () => {
                          setAddingTrackId(track.id);
                          try {
                            await onAddTrackToRoom(track, selectedMood);
                          } finally {
                            setAddingTrackId(null);
                          }
                        }}
                        className="min-h-[36px] px-3 py-1 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('playlist.addBtn')}</span>
                      </button>
                    ) : (
                      <>
                        <span className="hidden sm:inline text-[11px] tabular-nums text-zinc-400 shrink-0">
                          {formatDuration(track.duration)}
                        </span>

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              void handleTrackFeedback(
                                item,
                                item.userVote === 1 ? 0 : 1
                              )
                            }
                            aria-label={t('moods.likeTrack')}
                            title={t('moods.likeTrack')}
                            className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center transition-colors ${
                              item.userVote === 1
                                ? 'text-emerald-300 bg-emerald-500/15'
                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTrackFeedback(item, -1)}
                            aria-label={t('moods.dislikeTrack')}
                            title={t('moods.dislikeTrack')}
                            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleTrackFeedback(
                                item,
                                item.userVote === 1 ? 1 : 0,
                                !item.userTagged
                              )
                            }
                            aria-label={
                              item.userTagged
                                ? t('moods.taggedForMood')
                                : t('moods.tagForMood')
                            }
                            title={
                              item.userTagged
                                ? t('moods.taggedForMood')
                                : t('moods.tagForMood')
                            }
                            className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center transition-colors ${
                              item.userTagged
                                ? 'text-[#B9AEFF] bg-[#4A3BD1]/30'
                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                            }`}
                          >
                            <Tag className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
                            aria-label={
                              fav
                                ? t('common.removeFavorite')
                                : t('common.favorite')
                            }
                            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10"
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                fav ? 'fill-rose-400 text-rose-400' : ''
                              }`}
                            />
                          </button>
                          <SongRowContextMenu
                            track={track}
                            onPlay={() =>
                              playTrackList(
                                playableTracks,
                                idx,
                                false,
                                `VYBE Mood · ${moodTitle}`
                              )
                            }
                          />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
}
