import {
  ArrowUpRight,
  Disc3,
  ListPlus,
  Loader2,
  Pause,
  Play,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { fetchArtistProfile } from '../services/metadataService';
import { formatTime } from '../services/musicProvider';
import { ArtistProfileData } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

function useCurrentArtistStudioData() {
  const { currentTrack, artists, albums, tracks, registerTracks } = useVybe();
  const [remoteProfile, setRemoteProfile] = useState<ArtistProfileData | null>(
    null
  );
  const [loading, setLoading] = useState(false);

  const demoArtist = useMemo(
    () =>
      currentTrack.sourceType === 'demo'
        ? artists.find((a) => a.id === currentTrack.artistId) ?? artists[0]
        : null,
    [currentTrack.sourceType, currentTrack.artistId, artists]
  );

  useEffect(() => {
    if (currentTrack.sourceType === 'demo') {
      setRemoteProfile(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    fetchArtistProfile(
      currentTrack.artistName,
      currentTrack.musicBrainz?.artistId,
      controller.signal
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setRemoteProfile(data);
        if (data.popularTracks.length > 0) {
          registerTracks(data.popularTracks);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setRemoteProfile(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    currentTrack.sourceType,
    currentTrack.artistName,
    currentTrack.musicBrainz?.artistId,
    registerTracks,
  ]);

  const demoTracks = useMemo(() => {
    if (!demoArtist) return [];
    return tracks.filter(
      (t) => t.sourceType === 'demo' && t.artistId === demoArtist.id
    );
  }, [demoArtist, tracks]);

  const demoAlbums = useMemo(() => {
    if (!demoArtist) return [];
    return albums.filter((a) => a.artistId === demoArtist.id);
  }, [demoArtist, albums]);

  return {
    loading,
    isDemo: currentTrack.sourceType === 'demo',
    artistName: remoteProfile?.name || demoArtist?.name || currentTrack.artistName,
    artistId:
      remoteProfile?.artistId ||
      demoArtist?.id ||
      currentTrack.musicBrainz?.artistId ||
      undefined,
    origin: remoteProfile?.origin || demoArtist?.origin || '',
    activeYears: remoteProfile?.activeYears || demoArtist?.activeYears || '',
    genres:
      remoteProfile?.genres?.length
        ? remoteProfile.genres
        : demoArtist?.genres || [currentTrack.genre],
    bio: remoteProfile?.bio || demoArtist?.bio || null,
    image:
      remoteProfile?.image ||
      demoArtist?.artwork ||
      currentTrack.officialArtwork ||
      currentTrack.artwork,
    popularTracks: remoteProfile?.popularTracks?.length
      ? remoteProfile.popularTracks
      : demoTracks,
    releases: remoteProfile
      ? [
          ...remoteProfile.albums,
          ...remoteProfile.eps,
          ...remoteProfile.singles,
        ]
      : [],
    demoAlbums,
  };
}

export function ArtistInfoPanel() {
  const { navigateTo } = useVybe();
  const data = useCurrentArtistStudioData();

  return (
    <aside
      aria-label="Artist Profile"
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-3 overflow-hidden"
    >
      <div className="flex items-start gap-3">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 bg-zinc-900">
          <ArtworkImage
            src={data.image}
            alt={data.artistName}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-400">
            Artist Studio
          </p>
          <h2 className="font-display text-lg font-bold text-white truncate">
            {data.artistName}
          </h2>
          <p className="text-[11px] text-zinc-300/80 truncate">
            {[data.origin, data.activeYears].filter(Boolean).join(' · ') ||
              data.genres.slice(0, 2).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            navigateTo('artist', {
              artistId: data.artistId,
              artistName: data.artistName,
            })
          }
          title="Open Full Artist Profile"
          aria-label="Open Full Artist Profile"
          className="p-1.5 rounded-xl vybe-glass-subtle text-zinc-200 hover:text-white hover:bg-white/15 shrink-0"
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {data.genres.length > 0 && (
        <p className="text-[11px] text-zinc-300/90 truncate">
          {data.genres.slice(0, 4).join(' · ')}
        </p>
      )}

      <div className="flex-1 overflow-y-auto vybe-scroll pr-1">
        {data.loading ? (
          <div className="py-4 flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading artist profile...</span>
          </div>
        ) : (
          <p className="text-xs text-zinc-300/85 leading-relaxed">
            {data.bio ||
              `Explore official releases, popular tracks, and live metadata for ${data.artistName}.`}
          </p>
        )}
      </div>
    </aside>
  );
}

export function ArtistTracksPanel() {
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    addToQueue,
    resolvingTrackId,
  } = useVybe();
  const data = useCurrentArtistStudioData();

  return (
    <section
      aria-label="Popular Tracks"
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-2.5 overflow-hidden"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-semibold text-white">
          Popular Tracks · {data.artistName}
        </h3>
        {data.loading && <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin" />}
      </div>

      <div className="flex-1 overflow-y-auto vybe-scroll space-y-1 pr-1">
        {data.popularTracks.length === 0 ? (
          <p className="text-xs text-zinc-400 py-6 text-center">
            No additional popular tracks loaded yet.
          </p>
        ) : (
          data.popularTracks.slice(0, 12).map((tr, idx) => {
            const active = currentTrack.id === tr.id;
            const isResolving = resolvingTrackId === tr.id;
            return (
              <div
                key={tr.id}
                onClick={() =>
                  active
                    ? togglePlay()
                    : playTrack(
                        tr.id,
                        data.popularTracks.map((x) => x.id),
                        tr
                      )
                }
                className={`group flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                  active ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-4 text-[11px] font-mono-tabular text-zinc-400 text-right shrink-0">
                    {isResolving ? (
                      <Loader2 className="w-3 h-3 text-white animate-spin inline" />
                    ) : active && isPlaying ? (
                      <Pause className="w-3 h-3 text-white inline" />
                    ) : active ? (
                      <Play className="w-3 h-3 text-white inline" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                    <ArtworkImage
                      src={tr.artwork}
                      alt={tr.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">
                      {tr.title}
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {tr.albumTitle}
                    </p>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => addToQueue(tr.id, tr)}
                    aria-label={`Queue ${tr.title}`}
                    className="p-1 rounded text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono-tabular text-zinc-400">
                    {formatTime(tr.duration)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

export function ArtistReleasesPanel() {
  const { navigateTo } = useVybe();
  const data = useCurrentArtistStudioData();

  return (
    <section
      aria-label="Albums and Releases"
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-2.5 overflow-hidden"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-semibold text-white">
          Albums &amp; Releases
        </h3>
        <span className="text-[11px] text-zinc-400">
          {data.isDemo
            ? `${data.demoAlbums.length} demo`
            : `${data.releases.length} releases`}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto vybe-scroll pr-1">
        {data.isDemo ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {data.demoAlbums.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => navigateTo('album', { albumId: alb.id })}
                className="group p-2 rounded-2xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-1.5 bg-zinc-900">
                  <ArtworkImage
                    src={alb.artwork}
                    alt={alb.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <p className="text-xs font-medium text-white truncate">
                  {alb.title}
                </p>
                <p className="text-[10px] text-zinc-400 tabular-nums">
                  {alb.year} · Album
                </p>
              </button>
            ))}
          </div>
        ) : data.releases.length === 0 ? (
          <div className="py-6 flex flex-col items-center justify-center text-xs text-zinc-400">
            <Disc3 className="w-5 h-5 mb-1.5 opacity-60" />
            <span>No official discography releases found.</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {data.releases.slice(0, 12).map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() =>
                  navigateTo('mb-album', { mbReleaseId: rel.id })
                }
                className="group p-2 rounded-2xl bg-white/[0.05] hover:bg-white/12 text-left transition-colors"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-1.5 bg-zinc-900 flex items-center justify-center">
                  {rel.artwork ? (
                    <ArtworkImage
                      src={rel.artwork}
                      alt={rel.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <Disc3 className="w-6 h-6 text-zinc-500" />
                  )}
                </div>
                <p className="text-xs font-medium text-white truncate">
                  {rel.title}
                </p>
                <p className="text-[10px] text-zinc-400 truncate tabular-nums">
                  {rel.releaseDate ? rel.releaseDate.slice(0, 4) : 'Release'} ·{' '}
                  {rel.primaryType}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
