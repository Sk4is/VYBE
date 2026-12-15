import { Disc3, Heart, Minus, Pause, Play, Plus, Search, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { formatTime } from '../services/musicProvider';
import { ArtworkImage } from './ArtworkImage';
import { RatingBadge } from './RatingBadge';
import { SpotifyAdArtwork } from './SpotifyAdArtwork';

export function NowPlayingCard() {
  const {
    currentTrack,
    adState,
    isPlaying,
    togglePlay,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    lyricsState,
    lyricsOffset,
    adjustLyricsOffset,
    getPlaybackTimingSnapshot,
    subscribePlaybackTiming,
    duration,
    openShareTrack,
  } = useVybe();
  const { t } = useTranslation();

  const [liveTime, setLiveTime] = useState<number>(() =>
    getPlaybackTimingSnapshot().currentTime
  );

  useEffect(() => {
    const sync = () => {
      setLiveTime(getPlaybackTimingSnapshot().currentTime);
    };
    sync();
    const unsub = subscribePlaybackTiming(sync);
    if (!isPlaying) return unsub;
    const id = window.setInterval(sync, 500);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [isPlaying, currentTrack?.id, getPlaybackTimingSnapshot, subscribePlaybackTiming]);

  const isAdActive = adState.active;
  const adPauseBlocked = isAdActive && isPlaying && !adState.canPause;

  if (!currentTrack && !isAdActive) {
    return (
      <section
        aria-label={t('nowPlaying.title')}
        className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col items-center justify-center text-center gap-2 overflow-hidden"
      >
        <Disc3 className="w-6 h-6 text-zinc-400" />
        <p className="text-xs font-medium text-zinc-200">
          {t('player.noTrackSelected')}
        </p>
        <button
          type="button"
          onClick={() => navigateTo('search')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs text-white transition-colors"
        >
          <Search className="w-3 h-3" />
          <span>{t('player.searchSpotifyCta')}</span>
        </button>
      </section>
    );
  }

  const liked = !isAdActive && currentTrack ? isFavoriteTrack(currentTrack.id) : false;
  const effectiveDuration = isAdActive
    ? Math.max(1, adState.durationSec || 30)
    : Math.max(0, duration || currentTrack?.duration || 0);
  const effectiveLiveTime = isAdActive ? adState.progressSec : liveTime;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (effectiveLiveTime / effectiveDuration) * 100))
      : 0;

  const openArtist = () => {
    if (isAdActive || !currentTrack) return;
    navigateTo('artist', {
      artistId: currentTrack.artistId || undefined,
      artistName: currentTrack.artistName,
    });
  };

  const openAlbum = () => {
    if (isAdActive || !currentTrack) return;
    if (currentTrack.albumId && currentTrack.albumId.startsWith('sp-alb-')) {
      navigateTo('album', { albumId: currentTrack.albumId });
    } else {
      openArtist();
    }
  };

  return (
    <section
      aria-label={t('nowPlaying.title')}
      className="@container w-full h-full vybe-glass-floating rounded-3xl px-3.5 py-3 flex flex-col justify-between gap-2 overflow-hidden"
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={togglePlay}
          disabled={adPauseBlocked}
          aria-label={
            adPauseBlocked
              ? t('player.adControlsDisabled')
              : isPlaying
                ? t('common.pause')
                : t('common.play')
          }
          className="relative w-12 h-12 @[260px]:w-14 @[260px]:h-14 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 group shadow-lg disabled:cursor-not-allowed"
        >
          {isAdActive ? (
            <SpotifyAdArtwork variant="card" className="w-full h-full" />
          ) : (
            <ArtworkImage
              src={currentTrack!.artwork}
              alt={currentTrack!.title}
              className="w-full h-full object-cover"
            />
          )}
          {!adPauseBlocked && (
            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              {isPlaying ? (
                <Pause className="w-4 h-4 text-white fill-white" />
              ) : (
                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
              )}
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-400">
            {t('nowPlaying.title')}
          </p>
          {isAdActive ? (
            <>
              <p className="font-display text-sm font-semibold text-white truncate mt-0.5">
                {adState.label || t('player.adPlaying')}
              </p>
              <p className="text-xs text-zinc-300/85 truncate">Spotify</p>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={openAlbum}
                className="font-display text-sm font-semibold text-white truncate mt-0.5 hover:underline underline-offset-2 max-w-full text-left block"
              >
                {currentTrack!.title}
              </button>
              <div className="flex items-center gap-1 min-w-0 text-xs text-zinc-300/85">
                <button
                  type="button"
                  onClick={openArtist}
                  className="hover:text-white hover:underline underline-offset-2 truncate max-w-full text-left"
                >
                  {currentTrack!.artistName}
                </button>
                {currentTrack!.albumTitle && (
                  <>
                    <span className="text-zinc-500 shrink-0">·</span>
                    <button
                      type="button"
                      onClick={openAlbum}
                      className="text-zinc-400 hover:text-zinc-200 truncate text-left min-w-0"
                    >
                      {currentTrack!.albumTitle}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {!isAdActive && currentTrack && (
          <div className="flex items-center gap-1 shrink-0">
            <RatingBadge track={currentTrack} showWhenUnrated compact />
            <button
              type="button"
              onClick={() => openShareTrack(currentTrack)}
              aria-label={t('songMenu.shareTrack')}
              title={t('songMenu.shareTrack')}
              className="p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => toggleFavoriteTrack(currentTrack.id, currentTrack)}
              aria-label={liked ? t('common.removeFavorite') : t('common.favorite')}
              className={`p-2 rounded-xl transition-colors shrink-0 ${
                liked
                  ? 'text-rose-400 bg-white/10'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Live Hairline Progress & Footer Metadata */}
      <div className="space-y-1.5 shrink-0">
        {effectiveDuration > 0 && (
          <div className="flex items-center gap-2 text-[10px] font-mono-tabular text-zinc-400">
            <span className="shrink-0">{formatTime(effectiveLiveTime)}</span>
            <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${progressPct}%`,
                  background: 'var(--music-progress-active, #ffffff)',
                }}
              />
            </div>
            <span className="shrink-0">{formatTime(effectiveDuration)}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1 border-t border-white/10">
          <span className="truncate">
            {isAdActive
              ? t('player.adSubtitleSpotify')
              : currentTrack?.sourceType === 'local'
                ? t('nowPlaying.sourceLocal')
                : currentTrack?.sourceLabel || t('nowPlaying.sourceSpotify')}
          </span>

          {!isAdActive && lyricsState.synced && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] text-zinc-400">
                {t('lyrics.offsetLabel')}
              </span>
              <button
                type="button"
                onClick={() => adjustLyricsOffset(-0.25)}
                aria-label={t('lyrics.offsetEarlier')}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-zinc-200"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <span className="font-mono-tabular text-zinc-200 min-w-[34px] text-center">
                {lyricsOffset >= 0
                  ? `+${lyricsOffset.toFixed(1)}s`
                  : `${lyricsOffset.toFixed(1)}s`}
              </span>
              <button
                type="button"
                onClick={() => adjustLyricsOffset(0.25)}
                aria-label={t('lyrics.offsetLater')}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-zinc-200"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
