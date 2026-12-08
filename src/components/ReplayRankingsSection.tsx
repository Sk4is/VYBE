import {
  ChevronRight,
  Disc3,
  ListPlus,
  Play,
  TrendingDown,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n/useTranslation';
import { ReplaySummaryResponse, Track } from '../types/music';
import { ReplayThemeTokens } from '../utils/replayTheme';
import { ArtworkImage } from './ArtworkImage';

export type RankingWindowTab = 'week' | 'all';

interface RankedArtistRow {
  artistId: string;
  artistName: string;
  artwork: string;
  listenedMs: number;
  plays: number;
  uniqueTracks: number;
  genres: string[];
  sharePct: number;
  previousWeekMs?: number;
  deltaPct?: number | null;
}

interface RankedTrackRow {
  trackId: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  artwork: string;
  sourceType: string;
  listenedMs: number;
  plays: number;
  lastPlayedAt: number;
  sharePct?: number;
  previousWeekMs?: number;
  deltaPct?: number | null;
}

interface ReplayRankingsSectionProps {
  summary: ReplaySummaryResponse;
  theme: ReplayThemeTokens;
  reducedMotion: boolean;
  formatDuration: (ms: number) => string;
  toPlayableTrack: (item: RankedTrackRow) => Track;
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onAddToQueue: (track: Track) => void;
  onOpenArtistProfile: (artistId: string | undefined, artistName: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function ReplayRankingsSection({
  summary,
  theme,
  reducedMotion,
  formatDuration,
  toPlayableTrack,
  onPlayTrack,
  onAddToQueue,
  onOpenArtistProfile,
}: ReplayRankingsSectionProps) {
  const { t } = useTranslation();
  const [artistsTab, setArtistsTab] = useState<RankingWindowTab>('week');
  const [tracksTab, setTracksTab] = useState<RankingWindowTab>('week');
  const [hoveredArtistKey, setHoveredArtistKey] = useState<string | null>(null);
  const [hoveredTrackKey, setHoveredTrackKey] = useState<string | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<RankedArtistRow | null>(null);

  const artistsAllTime: RankedArtistRow[] = useMemo(
    () => summary.rankings?.artistsAllTime ?? summary.topArtists ?? [],
    [summary]
  );
  const artistsThisWeek: RankedArtistRow[] = useMemo(
    () => summary.rankings?.artistsThisWeek ?? [],
    [summary]
  );

  const tracksAllTime: RankedTrackRow[] = useMemo(
    () => summary.rankings?.tracksAllTime ?? summary.topTracks ?? [],
    [summary]
  );
  const tracksThisWeek: RankedTrackRow[] = useMemo(
    () => summary.rankings?.tracksThisWeek ?? [],
    [summary]
  );

  const activeArtists = artistsTab === 'week' ? artistsThisWeek : artistsAllTime;
  const activeTracks = tracksTab === 'week' ? tracksThisWeek : tracksAllTime;

  const maxArtistMs = useMemo(
    () => Math.max(1, ...activeArtists.map((a) => a.listenedMs)),
    [activeArtists]
  );
  const maxTrackMs = useMemo(
    () => Math.max(1, ...activeTracks.map((tr) => tr.listenedMs)),
    [activeTracks]
  );

  const selectedArtistTracks = useMemo(() => {
    if (!selectedArtist) return [];
    const byId = selectedArtist.artistId
      ? summary.artistTopTracks?.[selectedArtist.artistId]
      : undefined;
    const byName =
      summary.artistTopTracks?.[selectedArtist.artistName.toLowerCase()];
    const raw = byId ?? byName ?? [];
    return raw.map((item) => ({
      raw: item,
      playable: toPlayableTrack({
        ...item,
        lastPlayedAt: Date.now(),
      }),
    }));
  }, [selectedArtist, summary.artistTopTracks, toPlayableTrack]);

  const activeTrackPlayables = useMemo(
    () => activeTracks.map(toPlayableTrack),
    [activeTracks, toPlayableTrack]
  );

  return (
    <section
      data-testid="replay-rankings-section"
      aria-label={t('replay.rankingsSectionLabel')}
      className="grid grid-cols-1 xl:grid-cols-2 gap-5"
    >
      {/* MOST LISTENED ARTISTS — HORIZONTAL RANKING BAR CHART */}
      <div
        className="rounded-3xl vybe-glass-subtle p-5 sm:p-6 space-y-4 transition-colors duration-500"
        style={{ borderColor: theme.cardBorderColor }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {t('replay.topArtistsRankingTitle')}
            </h2>
            <p className="text-xs text-zinc-400">
              {t('replay.topArtistsRankingSub')}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={t('replay.topArtistsRankingTitle')}
            className="flex items-center p-1 rounded-xl bg-black/35 border border-white/10 gap-1"
          >
            {(
              [
                { id: 'week' as RankingWindowTab, label: t('replay.rangeThisWeek') },
                { id: 'all' as RankingWindowTab, label: t('replay.rangeAll') },
              ] as const
            ).map((tab) => {
              const active = artistsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setArtistsTab(tab.id)}
                  style={active ? theme.activePillStyle : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                    active
                      ? 'font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {activeArtists.length === 0 ? (
          <div className="rounded-2xl bg-black/25 border border-white/10 p-6 text-center space-y-3">
            <p className="text-sm text-zinc-300">
              {artistsTab === 'week'
                ? t('replay.weekEmptyArtists')
                : t('replay.allEmptyArtists')}
            </p>
            {artistsTab === 'week' && artistsAllTime.length > 0 && (
              <button
                type="button"
                onClick={() => setArtistsTab('all')}
                style={theme.activePillStyle}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-transform active:scale-95"
              >
                {t('replay.switchToAllTime')}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeArtists.slice(0, 8).map((art, idx) => {
              const pctOfMax = Math.max(
                6,
                Math.round((art.listenedMs / maxArtistMs) * 100)
              );
              const rowKey = `${artistsTab}-${art.artistId || art.artistName}`;
              const isHovered = hoveredArtistKey === rowKey;
              return (
                <div
                  key={rowKey}
                  className="relative"
                  onMouseEnter={() => setHoveredArtistKey(rowKey)}
                  onMouseLeave={() => setHoveredArtistKey(null)}
                >
                  <button
                    type="button"
                    data-testid={`ranking-artist-row-${idx + 1}`}
                    onClick={() => setSelectedArtist(art)}
                    onFocus={() => setHoveredArtistKey(rowKey)}
                    onBlur={() => setHoveredArtistKey(null)}
                    style={
                      reducedMotion
                        ? undefined
                        : { transitionDelay: `${Math.min(idx * 25, 160)}ms` }
                    }
                    className={`w-full text-left rounded-2xl p-2.5 sm:p-3 border transition-all duration-300 group ${
                      isHovered
                        ? 'bg-white/[0.09] border-white/25'
                        : 'bg-black/25 border-white/[0.07] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-6 text-xs font-semibold tabular-nums text-center shrink-0"
                        style={{
                          color: idx === 0 ? theme.accentHex : 'rgba(212,212,216,0.75)',
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <div className="w-10 h-10 rounded-full overflow-hidden bg-white/10 shrink-0 ring-1 ring-white/15 flex items-center justify-center">
                        {art.artwork ? (
                          <ArtworkImage
                            src={art.artwork}
                            alt={art.artistName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span
                            className="text-xs font-bold tracking-tight"
                            style={{ color: theme.accentHex }}
                          >
                            {getInitials(art.artistName)}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-sm font-medium text-white truncate">
                            {art.artistName}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            {artistsTab === 'week' &&
                              typeof art.deltaPct === 'number' && (
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${
                                    art.deltaPct >= 0
                                      ? 'text-emerald-300'
                                      : 'text-rose-300'
                                  }`}
                                >
                                  {art.deltaPct >= 0 ? (
                                    <TrendingUp className="w-3 h-3" />
                                  ) : (
                                    <TrendingDown className="w-3 h-3" />
                                  )}
                                  {art.deltaPct >= 0 ? `+${art.deltaPct}%` : `${art.deltaPct}%`}
                                </span>
                              )}
                            <span className="text-xs font-semibold text-white tabular-nums">
                              {formatDuration(art.listenedMs)}
                            </span>
                            <span className="text-[11px] text-zinc-400 tabular-nums w-9 text-right">
                              {art.sharePct}%
                            </span>
                          </div>
                        </div>

                        <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width] duration-700 ease-out"
                            style={{
                              width: `${pctOfMax}%`,
                              background:
                                idx === 0
                                  ? theme.barGradient
                                  : `linear-gradient(90deg, rgba(${theme.primaryStr}, ${
                                      0.8 - idx * 0.06
                                    }) 0%, rgba(${theme.accentStr}, ${0.88 - idx * 0.06}) 100%)`,
                            }}
                          />
                        </div>
                      </div>

                      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                  </button>

                  {isHovered && (
                    <div
                      role="tooltip"
                      className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-zinc-950/95 border border-white/15 shadow-xl text-[11px] text-zinc-200 absolute right-10 -top-7 z-20 pointer-events-none whitespace-nowrap tabular-nums"
                    >
                      <span>{t('replay.playsCount', { count: art.plays })}</span>
                      <span className="text-zinc-500">·</span>
                      <span>
                        {art.uniqueTracks} {t('replay.statTracks').toLowerCase()}
                      </span>
                      <span className="text-zinc-500">·</span>
                      <span style={{ color: theme.accentHex }}>
                        {t('replay.artistShare', { pct: art.sharePct })}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MOST LISTENED TRACKS — HORIZONTAL RANKING BAR CHART */}
      <div
        className="rounded-3xl vybe-glass-subtle p-5 sm:p-6 space-y-4 transition-colors duration-500"
        style={{ borderColor: theme.cardBorderColor }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {t('replay.topTracksRankingTitle')}
            </h2>
            <p className="text-xs text-zinc-400">
              {t('replay.topTracksRankingSub')}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={t('replay.topTracksRankingTitle')}
            className="flex items-center p-1 rounded-xl bg-black/35 border border-white/10 gap-1"
          >
            {(
              [
                { id: 'week' as RankingWindowTab, label: t('replay.rangeThisWeek') },
                { id: 'all' as RankingWindowTab, label: t('replay.rangeAll') },
              ] as const
            ).map((tab) => {
              const active = tracksTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTracksTab(tab.id)}
                  style={active ? theme.activePillStyle : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                    active
                      ? 'font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {activeTracks.length === 0 ? (
          <div className="rounded-2xl bg-black/25 border border-white/10 p-6 text-center space-y-3">
            <p className="text-sm text-zinc-300">
              {tracksTab === 'week'
                ? t('replay.weekEmptyTracks')
                : t('replay.allEmptyTracks')}
            </p>
            {tracksTab === 'week' && tracksAllTime.length > 0 && (
              <button
                type="button"
                onClick={() => setTracksTab('all')}
                style={theme.activePillStyle}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-transform active:scale-95"
              >
                {t('replay.switchToAllTime')}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeTracks.slice(0, 8).map((tr, idx) => {
              const pctOfMax = Math.max(
                6,
                Math.round((tr.listenedMs / maxTrackMs) * 100)
              );
              const rowKey = `${tracksTab}-${tr.trackId}`;
              const isHovered = hoveredTrackKey === rowKey;
              const playable = activeTrackPlayables[idx];

              return (
                <div
                  key={rowKey}
                  className="relative"
                  onMouseEnter={() => setHoveredTrackKey(rowKey)}
                  onMouseLeave={() => setHoveredTrackKey(null)}
                >
                  <div
                    data-testid={`ranking-track-row-${idx + 1}`}
                    className={`w-full rounded-2xl p-2.5 sm:p-3 border transition-all duration-300 flex items-center gap-2.5 min-w-0 ${
                      isHovered
                        ? 'bg-white/[0.09] border-white/25'
                        : 'bg-black/25 border-white/[0.07] hover:bg-white/[0.07]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(playable, activeTrackPlayables)}
                      onFocus={() => setHoveredTrackKey(rowKey)}
                      onBlur={() => setHoveredTrackKey(null)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                    >
                      <span
                        className="w-6 text-xs font-semibold tabular-nums text-center shrink-0"
                        style={{
                          color: idx === 0 ? theme.accentHex : 'rgba(212,212,216,0.75)',
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                        {tr.artwork ? (
                          <ArtworkImage
                            src={tr.artwork}
                            alt={tr.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-4 h-4 text-zinc-400" />
                        )}
                        <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <Play className="w-3.5 h-3.5 text-white fill-white" />
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {tr.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {tr.artistName}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-xs font-semibold text-white">
                              {formatDuration(tr.listenedMs)}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {t('replay.playsCount', { count: tr.plays })}
                            </p>
                          </div>
                        </div>

                        <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width] duration-700 ease-out"
                            style={{
                              width: `${pctOfMax}%`,
                              background:
                                idx === 0
                                  ? theme.barGradient
                                  : `linear-gradient(90deg, rgba(${theme.primaryStr}, ${
                                      0.8 - idx * 0.06
                                    }) 0%, rgba(${theme.accentStr}, ${0.88 - idx * 0.06}) 100%)`,
                            }}
                          />
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddToQueue(playable)}
                      aria-label={t('replay.addToQueueAction')}
                      title={t('replay.addToQueueAction')}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                  </div>

                  {isHovered && typeof tr.sharePct === 'number' && (
                    <div
                      role="tooltip"
                      className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-zinc-950/95 border border-white/15 shadow-xl text-[11px] text-zinc-200 absolute right-12 -top-7 z-20 pointer-events-none whitespace-nowrap tabular-nums"
                    >
                      <span>{t('replay.playsCount', { count: tr.plays })}</span>
                      <span className="text-zinc-500">·</span>
                      <span style={{ color: theme.accentHex }}>
                        {t('replay.trackShare', { pct: tr.sharePct })}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ARTIST DRILLDOWN MODAL */}
      {selectedArtist &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="replay-artist-drilldown"
            role="dialog"
            aria-modal="true"
            aria-label={selectedArtist.artistName}
            className="fixed inset-0 z-[145] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
            onClick={() => setSelectedArtist(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl vybe-glass-strong border border-white/15 p-5 sm:p-6 shadow-2xl space-y-5 max-h-[88dvh] overflow-y-auto vybe-scroll"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className="w-16 h-16 rounded-full overflow-hidden bg-white/10 ring-2 shrink-0 flex items-center justify-center"
                    style={{ borderColor: theme.accentHex }}
                  >
                    {selectedArtist.artwork ? (
                      <ArtworkImage
                        src={selectedArtist.artwork}
                        alt={selectedArtist.artistName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span
                        className="text-lg font-bold"
                        style={{ color: theme.accentHex }}
                      >
                        {getInitials(selectedArtist.artistName)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-xl font-bold text-white truncate">
                      {selectedArtist.artistName}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-0.5 tabular-nums">
                      {formatDuration(selectedArtist.listenedMs)} ·{' '}
                      {t('replay.playsCount', { count: selectedArtist.plays })} ·{' '}
                      {t('replay.artistShare', { pct: selectedArtist.sharePct })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedArtist(null)}
                  aria-label={t('common.close')}
                  className="p-2 rounded-xl bg-white/[0.08] hover:bg-white/15 text-zinc-200 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t('replay.artistTopTracksHeading')}
                </p>
                {selectedArtistTracks.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-3">
                    {t('replay.artistTopTracksEmpty')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedArtistTracks.map(({ raw, playable }, i) => (
                      <div
                        key={raw.trackId}
                        className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.07]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onPlayTrack(
                              playable,
                              selectedArtistTracks.map((x) => x.playable)
                            );
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                        >
                          <span className="w-5 text-xs font-mono-tabular text-zinc-400 text-center shrink-0">
                            {i + 1}
                          </span>
                          <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                            {raw.artwork ? (
                              <ArtworkImage
                                src={raw.artwork}
                                alt={raw.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Disc3 className="w-4 h-4 text-zinc-400" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-white truncate">
                              {raw.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                              {formatDuration(raw.listenedMs)} ·{' '}
                              {t('replay.playsCount', { count: raw.plays })}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(playable)}
                          aria-label={t('replay.addToQueueAction')}
                          title={t('replay.addToQueueAction')}
                          className="min-w-[36px] min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    const art = selectedArtist;
                    setSelectedArtist(null);
                    onOpenArtistProfile(art.artistId || undefined, art.artistName);
                  }}
                  style={theme.activePillStyle}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-transform active:scale-95"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{t('replay.openArtistProfile')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
