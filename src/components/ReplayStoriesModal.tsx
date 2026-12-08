import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  ReplayMusicArchetype,
  ReplayRange,
  ReplaySummaryResponse,
  Track,
} from '../types/music';
import { resolveReplayThemeTokens } from '../utils/replayTheme';
import { ArtworkImage } from './ArtworkImage';
import { ReplayIdentityEmblem } from './ReplayIdentityEmblem';

function formatListenedDuration(
  ms: number,
  t: ReturnType<typeof useTranslation>['t']
): string {
  const totalMin = Math.max(1, Math.round(ms / 60_000));
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return t('replay.hoursMinutes', { h, m });
  return t('replay.minutesShort', { m: totalMin });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

interface StorySlide {
  id:
    | 'intro'
    | 'artist'
    | 'podium'
    | 'track'
    | 'album'
    | 'rhythm'
    | 'identity'
    | 'outro';
  kicker: string;
  headline: string;
  subline: string;
  artwork?: string;
  circularArt?: boolean;
  statBig?: string;
  statLabel?: string;
  badgeText?: string;
  trackToPlay?: Track | null;
  archetype?: ReplayMusicArchetype;
  hourlySparkline?: number[];
  listItems?: Array<{
    rank: number;
    label: string;
    meta: string;
    artwork?: string;
    pct: number;
  }>;
  summaryRows?: Array<{
    label: string;
    value: string;
  }>;
}

export function ReplayStoriesModal({
  open,
  onClose,
  summary,
  range,
  onOpenShare,
}: {
  open: boolean;
  onClose: () => void;
  summary: ReplaySummaryResponse | null;
  range: ReplayRange;
  onOpenShare: () => void;
}) {
  const {
    settings,
    user,
    activePalette,
    playTrack,
    getTrackById,
    registerTracks,
  } = useVybe();
  const { t, language } = useTranslation();

  const theme = useMemo(
    () => resolveReplayThemeTokens(activePalette),
    [activePalette]
  );

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const rangeLabel = useMemo(() => {
    switch (range) {
      case 'today':
        return t('replay.rangeToday');
      case '7d':
        return t('replay.range7d');
      case '30d':
        return t('replay.range30d');
      case 'year':
        return t('replay.rangeYear');
      default:
        return t('replay.rangeAll');
    }
  }, [range, t]);

  const slides = useMemo<StorySlide[]>(() => {
    if (!summary) return [];
    const list: StorySlide[] = [];
    const locale = language === 'es' ? 'es-ES' : 'en-US';
    const sinceDate = summary.trackingStartedAt
      ? new Date(summary.trackingStartedAt).toLocaleDateString(locale, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : '';

    const deltaLabel =
      summary.previousTotals?.hasPreviousData &&
      summary.previousTotals.deltaListenedPct !== null
        ? `${
            summary.previousTotals.deltaListenedPct >= 0 ? '+' : ''
          }${summary.previousTotals.deltaListenedPct}% ${t('replay.vsPrevious')}`
        : undefined;

    list.push({
      id: 'intro',
      kicker: `${rangeLabel} · VYBE Replay`,
      headline: t('replay.storySlideIntro'),
      subline: sinceDate
        ? t('replay.trackingSince', { date: sinceDate })
        : user?.displayName || 'VYBE',
      statBig: formatListenedDuration(summary.totals.listenedMs, t),
      statLabel:
        deltaLabel || `${t('replay.statPlays')}: ${summary.totals.plays}`,
    });

    const topArtist = summary.topArtists[0];
    if (topArtist) {
      list.push({
        id: 'artist',
        kicker: t('replay.storySlideTopArtist'),
        headline: topArtist.artistName,
        subline: `${formatListenedDuration(topArtist.listenedMs, t)} · ${t(
          'replay.playsCount',
          { count: topArtist.plays }
        )}`,
        badgeText: t('replay.artistShare', { pct: topArtist.sharePct }),
        artwork: topArtist.artwork,
        circularArt: true,
      });
    }

    if (summary.topArtists.length > 1) {
      const maxArtistMs = Math.max(1, summary.topArtists[0].listenedMs);
      list.push({
        id: 'podium',
        kicker: t('replay.storySlidePodium'),
        headline: t('replay.topArtistsTitle'),
        subline: `${summary.totals.uniqueArtists} ${t('replay.statArtists').toLowerCase()}`,
        listItems: summary.topArtists.slice(0, 5).map((art, idx) => ({
          rank: idx + 1,
          label: art.artistName,
          meta: `${formatListenedDuration(art.listenedMs, t)} · ${art.sharePct}%`,
          artwork: art.artwork,
          pct: Math.max(10, Math.round((art.listenedMs / maxArtistMs) * 100)),
        })),
      });
    }

    const topTrack = summary.topTracks[0];
    if (topTrack) {
      const existing = getTrackById(topTrack.trackId);
      const playable: Track = existing ?? {
        id: topTrack.trackId,
        spotifyId: topTrack.trackId.startsWith('sp-trk-')
          ? topTrack.trackId.slice(7)
          : undefined,
        spotifyUri: topTrack.trackId.startsWith('sp-trk-')
          ? `spotify:track:${topTrack.trackId.slice(7)}`
          : undefined,
        sourceType: topTrack.sourceType === 'local' ? 'local' : 'spotify',
        title: topTrack.title,
        artistId: topTrack.artistId || '',
        artistName: topTrack.artistName,
        albumId: topTrack.albumId || '',
        albumTitle: topTrack.albumTitle || '',
        trackNumber: 1,
        duration: 180,
        artwork: topTrack.artwork,
        genre: '',
        sourceLabel: topTrack.sourceType === 'local' ? 'Local' : 'Spotify',
        lyrics: null,
        isPlayable: true,
      };
      list.push({
        id: 'track',
        kicker: t('replay.storySlideTopTrack'),
        headline: topTrack.title,
        subline: `${topTrack.artistName} · ${formatListenedDuration(
          topTrack.listenedMs,
          t
        )}`,
        badgeText: t('replay.playsCount', { count: topTrack.plays }),
        artwork: topTrack.artwork,
        trackToPlay: playable,
      });
    }

    const topAlbum = summary.topAlbums[0];
    if (topAlbum) {
      list.push({
        id: 'album',
        kicker: t('replay.storySlideTopAlbum'),
        headline: topAlbum.albumTitle,
        subline: `${topAlbum.artistName} · ${formatListenedDuration(
          topAlbum.listenedMs,
          t
        )}`,
        badgeText: t('replay.playsCount', { count: topAlbum.plays }),
        artwork: topAlbum.artwork,
      });
    }

    const periodLabel = summary.patterns.peakPeriod
      ? summary.patterns.peakPeriod === 'morning'
        ? t('replay.periodMorning')
        : summary.patterns.peakPeriod === 'afternoon'
          ? t('replay.periodAfternoon')
          : summary.patterns.peakPeriod === 'evening'
            ? t('replay.periodEvening')
            : t('replay.periodNight')
      : '—';
    const hourStr =
      summary.patterns.peakHour !== null
        ? `${String(summary.patterns.peakHour).padStart(2, '0')}:00`
        : '';

    list.push({
      id: 'rhythm',
      kicker: t('replay.storySlideRhythm'),
      headline: periodLabel,
      subline: hourStr
        ? `${t('replay.peakWindow')} · ${hourStr}`
        : t('replay.storySlideOutro'),
      hourlySparkline: summary.patterns.hourlyMs,
      statBig:
        summary.topGenres.length > 0
          ? summary.topGenres
              .slice(0, 2)
              .map((g) => g.genre)
              .join(' · ')
          : undefined,
      statLabel:
        summary.topGenres.length > 0 ? t('replay.topGenresTitle') : undefined,
    });

    if (summary.identity) {
      list.push({
        id: 'identity',
        kicker: t('replay.storySlideIdentity'),
        headline: t(`replay.archetype.${summary.identity.archetype}`),
        subline: t(`replay.archetypeDesc.${summary.identity.archetype}`),
        archetype: summary.identity.archetype,
        statBig: t('replay.daysUnit', { count: summary.totals.streakDays }),
        statLabel: `${t('replay.statStreak')} · ${t('replay.identityAvgDaily', {
          min: summary.identity.avgDailyMinutes,
        })}`,
      });
    }

    // Outro final summary card
    list.push({
      id: 'outro',
      kicker: rangeLabel,
      headline: t('replay.storySummaryTitle'),
      subline: t('replay.storySlideOutro'),
      archetype: summary.identity?.archetype,
      summaryRows: [
        {
          label: t('replay.statListeningTime'),
          value: formatListenedDuration(summary.totals.listenedMs, t),
        },
        {
          label: t('replay.storySlideTopArtist'),
          value: topArtist?.artistName || '—',
        },
        {
          label: t('replay.storySlideTopTrack'),
          value: topTrack?.title || '—',
        },
        {
          label: t('replay.statStreak'),
          value: t('replay.daysUnit', { count: summary.totals.streakDays }),
        },
      ],
    });

    return list;
  }, [summary, rangeLabel, language, user?.displayName, t, getTrackById]);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setPaused(false);
    }
  }, [open]);

  // Auto-pause when tab leaves foreground
  useEffect(() => {
    if (!open) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [open]);

  // Auto-advance timer (disabled when paused, reducedMotion, or single slide)
  useEffect(() => {
    if (!open || paused || settings.reducedMotion || slides.length <= 1) return;
    const timer = window.setTimeout(() => {
      setIndex((cur) => (cur + 1 < slides.length ? cur + 1 : cur));
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [open, paused, index, slides.length, settings.reducedMotion]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        setIndex((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, slides.length]);

  if (!open || !summary || slides.length === 0 || typeof document === 'undefined') {
    return null;
  }

  const activeSlide = slides[Math.min(index, slides.length - 1)];

  return createPortal(
    <div
      data-testid="replay-stories-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('replay.storiesTitle')}
      className="fixed inset-0 z-[170] bg-black/88 backdrop-blur-2xl flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartXRef.current;
          const end = e.changedTouches[0]?.clientX ?? null;
          touchStartXRef.current = null;
          if (start === null || end === null) return;
          const delta = end - start;
          if (delta < -48) {
            setIndex((i) => Math.min(slides.length - 1, i + 1));
          } else if (delta > 48) {
            setIndex((i) => Math.max(0, i - 1));
          }
        }}
        style={{
          background: theme.heroBackground,
          borderColor: theme.cardBorderColor,
        }}
        className="relative w-full max-w-[440px] h-[min(780px,92dvh)] rounded-3xl overflow-hidden border shadow-2xl flex flex-col justify-between p-5 sm:p-6 select-none"
      >
        {/* Top Segmented Progress Bar + Controls */}
        <div className="relative z-20 space-y-3">
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${slides.length}, minmax(0, 1fr))` }}
          >
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`${idx + 1} / ${slides.length}`}
                onClick={() => setIndex(idx)}
                className="h-1.5 rounded-full bg-white/20 overflow-hidden"
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: idx <= index ? '100%' : '0%',
                    backgroundColor:
                      idx < index
                        ? '#FFFFFF'
                        : idx === index
                          ? theme.accentHex
                          : 'transparent',
                  }}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: theme.accentHex }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('replay.storiesTitle')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? t('replay.storyResume') : t('replay.storyPause')}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Center Story Content */}
        <div
          key={activeSlide.id}
          className="relative z-20 flex-1 flex flex-col items-center justify-center text-center px-2 space-y-4 overflow-y-auto vybe-scroll py-2"
        >
          <p
            className="text-xs font-semibold uppercase tracking-[0.18em]"
            style={{ color: theme.accentHex }}
          >
            {activeSlide.kicker}
          </p>

          {activeSlide.archetype && activeSlide.id === 'identity' && (
            <div
              className="w-32 h-32 rounded-3xl bg-black/35 border border-white/12 flex items-center justify-center"
              style={{ boxShadow: `0 18px 44px -14px rgba(${theme.glowStr}, 0.55)` }}
            >
              <ReplayIdentityEmblem
                archetype={activeSlide.archetype}
                size={112}
                primaryHex={theme.primaryHex}
                accentHex={theme.accentHex}
                glowHex={theme.glowHex}
                reducedMotion={settings.reducedMotion}
              />
            </div>
          )}

          {(activeSlide.id === 'artist' ||
            activeSlide.id === 'track' ||
            activeSlide.id === 'album') && (
            <div
              className={`w-40 h-40 sm:w-48 sm:h-48 overflow-hidden ring-1 ring-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-black/40 flex items-center justify-center ${
                activeSlide.circularArt ? 'rounded-full' : 'rounded-3xl'
              }`}
            >
              {activeSlide.artwork ? (
                <ArtworkImage
                  src={activeSlide.artwork}
                  alt={activeSlide.headline}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span
                  className="font-display text-4xl font-bold"
                  style={{ color: theme.accentHex }}
                >
                  {getInitials(activeSlide.headline)}
                </span>
              )}
            </div>
          )}

          <div className="space-y-2 max-w-sm">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight">
              {activeSlide.headline}
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">
              {activeSlide.subline}
            </p>
            {activeSlide.badgeText && (
              <p
                className="text-xs font-semibold font-mono-tabular"
                style={{ color: theme.accentHex }}
              >
                {activeSlide.badgeText}
              </p>
            )}
          </div>

          {activeSlide.listItems && (
            <div className="w-full space-y-2 text-left pt-1">
              {activeSlide.listItems.map((item) => (
                <div
                  key={`${item.rank}-${item.label}`}
                  className="rounded-xl bg-white/[0.07] border border-white/10 px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="w-5 text-xs font-bold font-mono-tabular shrink-0"
                      style={{ color: theme.accentHex }}
                    >
                      #{item.rank}
                    </span>
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                      {item.artwork ? (
                        <ArtworkImage
                          src={item.artwork}
                          alt={item.label}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-bold text-zinc-300">
                          {getInitials(item.label)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-zinc-300 font-mono-tabular truncate">
                        {item.meta}
                      </p>
                    </div>
                  </div>
                  <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${item.pct}%`,
                        background: theme.barGradient,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSlide.hourlySparkline && (
            <div className="w-full max-w-xs h-16 flex items-end gap-1 pt-2 px-2">
              {(() => {
                const maxVal = Math.max(1, ...activeSlide.hourlySparkline);
                return activeSlide.hourlySparkline.map((ms, hr) => {
                  const hPct = ms > 0 ? Math.max(12, Math.round((ms / maxVal) * 100)) : 8;
                  return (
                    <div
                      key={hr}
                      className="flex-1 rounded-t-sm"
                      style={{
                        height: `${hPct}%`,
                        backgroundColor:
                          ms > 0
                            ? hr === summary.patterns.peakHour
                              ? theme.accentHex
                              : `rgba(${theme.primaryStr}, 0.72)`
                            : 'rgba(255,255,255,0.1)',
                      }}
                    />
                  );
                });
              })()}
            </div>
          )}

          {activeSlide.summaryRows && (
            <div className="w-full grid grid-cols-2 gap-2.5 text-left pt-1">
              {activeSlide.summaryRows.map((row) => (
                <div
                  key={row.label}
                  className="rounded-2xl bg-white/[0.07] border border-white/10 p-3 space-y-1"
                >
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 truncate">
                    {row.label}
                  </p>
                  <p className="text-sm font-bold text-white truncate font-mono-tabular">
                    {row.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {activeSlide.statBig && (
            <div className="rounded-2xl bg-white/[0.08] border border-white/12 px-5 py-3.5 space-y-0.5">
              <p className="font-display text-2xl font-bold text-white font-mono-tabular capitalize">
                {activeSlide.statBig}
              </p>
              {activeSlide.statLabel && (
                <p className="text-xs text-zinc-300">{activeSlide.statLabel}</p>
              )}
            </div>
          )}

          {activeSlide.trackToPlay && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  const tr = activeSlide.trackToPlay!;
                  registerTracks([tr], false);
                  playTrack(tr.id, [tr.id], tr, 0, 'VYBE Replay');
                }}
                style={theme.activePillStyle}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold shadow-lg transition-transform active:scale-95 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('common.play')}</span>
              </button>
              <p className="text-[10px] text-zinc-400">
                {t('replay.storyPlayHint')}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Navigation */}
        <div className="relative z-20 flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="min-h-[42px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-xs font-medium text-white flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{t('nav.back')}</span>
          </button>

          {index === slides.length - 1 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIndex(0);
                  setPaused(false);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('replay.storyRestart')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShare();
                }}
                style={theme.activePillStyle}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-transform active:scale-95 shadow-lg whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t('replay.shareCardCta')}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
              className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <span className="font-mono-tabular">{`${index + 1}/${slides.length}`}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <Disc3
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-16 w-56 h-56 text-white/[0.04]"
        />
      </div>
    </div>,
    document.body
  );
}
