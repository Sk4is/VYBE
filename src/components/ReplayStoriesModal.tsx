import {
  Award,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Pause,
  Play,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ReplayRange, ReplaySummaryResponse, Track } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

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

interface StorySlide {
  id: string;
  kicker: string;
  headline: string;
  subline: string;
  artwork?: string;
  statBig?: string;
  statLabel?: string;
  gradient: string;
  trackToPlay?: Track | null;
  listItems?: Array<{
    rank: number;
    label: string;
    meta: string;
    artwork?: string;
  }>;
  badgeText?: string;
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
  const { settings, user, playTrack, getTrackById, registerTracks } = useVybe();
  const { t, language } = useTranslation();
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
      statLabel: deltaLabel || `${t('replay.statPlays')}: ${summary.totals.plays}`,
      gradient: 'from-[#1a1336] via-[#0d0b1a] to-[#06060b]',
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
        gradient: 'from-[#2d1c48] via-[#120f1e] to-[#08070d]',
      });
    }

    if (summary.topArtists.length > 1) {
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
        })),
        gradient: 'from-[#241645] via-[#100d20] to-[#07070c]',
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
        artwork: topTrack.artwork,
        gradient: 'from-[#18294d] via-[#101426] to-[#08070d]',
        trackToPlay: playable,
      });
    }

    if (summary.identity) {
      list.push({
        id: 'identity',
        kicker: t('replay.storySlideIdentity'),
        headline: t(`replay.archetype.${summary.identity.archetype}`),
        subline: t(`replay.archetypeDesc.${summary.identity.archetype}`),
        statBig: t('replay.daysUnit', { count: summary.totals.streakDays }),
        statLabel: `${t('replay.statStreak')} · ${t('replay.identityAvgDaily', {
          min: summary.identity.avgDailyMinutes,
        })}`,
        gradient: 'from-[#321b5c] via-[#141028] to-[#07070c]',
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
      statBig:
        summary.topGenres.length > 0
          ? summary.topGenres.slice(0, 2).map((g) => g.genre).join(' · ')
          : undefined,
      statLabel: summary.topGenres.length > 0 ? t('replay.topGenresTitle') : undefined,
      gradient: 'from-[#1e1945] via-[#110f24] to-[#06060a]',
    });

    return list;
  }, [summary, rangeLabel, language, user?.displayName, t, getTrackById]);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setPaused(false);
    }
  }, [open]);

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
        className={`relative w-full max-w-[430px] h-[min(760px,92dvh)] rounded-3xl overflow-hidden border border-white/15 shadow-2xl bg-gradient-to-b ${activeSlide.gradient} flex flex-col justify-between p-5 sm:p-6 select-none`}
      >
        {/* Top Progress Bars + Controls */}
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
                className="h-1 rounded-full bg-white/20 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    idx < index
                      ? 'w-full bg-white'
                      : idx === index
                        ? 'w-full bg-[#7969F5]'
                        : 'w-0 bg-transparent'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B9AEFF]">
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
        <div className="relative z-20 flex-1 flex flex-col items-center justify-center text-center px-2 space-y-4 overflow-y-auto vybe-scroll">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B9AEFF]">
            {activeSlide.kicker}
          </p>

          {activeSlide.id === 'identity' && (
            <div className="w-14 h-14 rounded-2xl bg-[#4A3BD1]/35 border border-[#7969F5]/50 flex items-center justify-center text-[#B9AEFF]">
              <Award className="w-7 h-7" />
            </div>
          )}

          {activeSlide.artwork && (
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-3xl overflow-hidden ring-1 ring-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
              <ArtworkImage
                src={activeSlide.artwork}
                alt={activeSlide.headline}
                className="w-full h-full object-cover"
              />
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
              <p className="text-xs font-semibold text-[#B9AEFF] font-mono-tabular">
                {activeSlide.badgeText}
              </p>
            )}
          </div>

          {activeSlide.listItems && (
            <div className="w-full space-y-2 text-left pt-1">
              {activeSlide.listItems.map((item) => (
                <div
                  key={`${item.rank}-${item.label}`}
                  className="rounded-xl bg-white/[0.07] border border-white/10 px-3 py-2 flex items-center gap-3"
                >
                  <span className="w-5 text-xs font-bold font-mono-tabular text-[#B9AEFF]">
                    #{item.rank}
                  </span>
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-white/10 shrink-0">
                    {item.artwork && (
                      <ArtworkImage
                        src={item.artwork}
                        alt={item.label}
                        className="w-full h-full object-cover"
                      />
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
            <button
              type="button"
              onClick={() => {
                const tr = activeSlide.trackToPlay!;
                registerTracks([tr], false);
                playTrack(tr.id, [tr.id], tr, 0, 'VYBE Replay');
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#4A3BD1] hover:bg-[#7969F5] text-white text-xs font-semibold shadow-lg transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{t('common.play')}</span>
            </button>
          )}
        </div>

        {/* Bottom Navigation */}
        <div className="relative z-20 flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="min-h-[42px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-xs font-medium text-white flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{t('nav.back')}</span>
          </button>

          {index === slides.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShare();
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#4A3BD1] hover:bg-[#7969F5] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors shadow-lg"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('replay.shareCardCta')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
              className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors"
            >
              <span>{`${index + 1}/${slides.length}`}</span>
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
