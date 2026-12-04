import {
  ArrowUpRight,
  CornerDownRight,
  Disc3,
  ListPlus,
  Loader2,
  Pause,
  Play,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { formatTime } from '../services/musicProvider';
import { fetchSpotifyArtistProfile } from '../services/spotifyProvider';
import { SpotifyArtistProfileData } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

function useCurrentArtistStudioData() {
  const { currentTrack, spotifyStatus, registerTracks } = useVybe();
  const [profile, setProfile] = useState<SpotifyArtistProfileData | null>(null);
  const [loading, setLoading] = useState(false);

  const spAuthenticated = Boolean(spotifyStatus?.authenticated);

  useEffect(() => {
    if (!currentTrack || !spAuthenticated) {
      setProfile(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const artistId = currentTrack.artistId?.startsWith('sp-art-')
      ? currentTrack.artistId
      : undefined;

    fetchSpotifyArtistProfile(
      {
        id: artistId,
        name: currentTrack.artistName,
      },
      controller.signal
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setProfile(data);
        if (data.popularTracks.length > 0) {
          registerTracks(data.popularTracks);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfile(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [currentTrack, spAuthenticated, registerTracks]);

  const releases = profile
    ? [...profile.albums, ...profile.singlesAndEps, ...profile.compilations]
    : [];

  return {
    hasTrack: Boolean(currentTrack),
    loading,
    artistName: profile?.name || currentTrack?.artistName || 'Select a Song',
    artistId:
      profile?.id ||
      (currentTrack?.artistId?.startsWith('sp-art-')
        ? currentTrack.artistId
        : undefined),
    genres: profile?.genres || (currentTrack?.genre ? [currentTrack.genre] : []),
    followers: profile?.followers ?? null,
    image: profile?.artwork || currentTrack?.artwork || '',
    popularTracks: profile?.popularTracks || [],
    releases,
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
        <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 ring-1 ring-white/20 bg-zinc-900 flex items-center justify-center">
          {data.image ? (
            <ArtworkImage
              src={data.image}
              alt={data.artistName}
              className="w-full h-full object-cover"
            />
          ) : (
            <Disc3 className="w-6 h-6 text-zinc-500" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-400">
            Artist Studio
          </p>
          <h2 className="font-display text-lg font-bold text-white truncate">
            {data.artistName}
          </h2>
          <p className="text-[11px] text-zinc-300/80 truncate">
            {data.followers && data.followers > 0
              ? `${data.followers.toLocaleString()} followers`
              : data.genres.slice(0, 2).join(' · ') || 'Spotify Artist'}
          </p>
        </div>
        {data.hasTrack && (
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
        )}
      </div>

      {data.genres.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {data.genres.slice(0, 4).map((g) => (
            <span
              key={g}
              className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[10px] text-zinc-200 capitalize"
            >
              {g}
            </span>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto vybe-scroll pr-1">
        {data.loading ? (
          <div className="py-4 flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading Spotify artist profile...</span>
          </div>
        ) : !data.hasTrack ? (
          <p className="text-xs text-zinc-400 leading-relaxed">
            Play any Spotify song to inspect the artist&apos;s genres, top
            tracks, and discography here.
          </p>
        ) : (
          <p className="text-xs text-zinc-300/85 leading-relaxed">
            Explore {data.artistName}&apos;s top Spotify songs and complete
            release catalog.
          </p>
        )}
      </div>
    </aside>
  );
}

export function ArtistTracksPanel() {
  const { currentTrack, isPlaying, playTrackList, togglePlay, playNext, addToQueue } =
    useVybe();
  const data = useCurrentArtistStudioData();

  return (
    <section
      aria-label="Popular Tracks"
      className="w-full h-full vybe-glass-floating rounded-3xl p-4 flex flex-col gap-2.5 overflow-hidden"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-semibold text-white truncate">
          Popular · {data.artistName}
        </h3>
        {data.loading && (
          <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0" />
        )}
      </div>

      <div className="flex-1 overflow-y-auto vybe-scroll space-y-1 pr-1">
        {data.popularTracks.length === 0 ? (
          <p className="text-xs text-zinc-400 py-6 text-center">
            {data.hasTrack
              ? 'No additional popular tracks loaded yet.'
              : 'Play a song to view popular tracks.'}
          </p>
        ) : (
          data.popularTracks.slice(0, 12).map((tr, idx) => {
            const active = currentTrack?.id === tr.id;
            return (
              <div
                key={tr.id}
                onClick={() =>
                  active ? togglePlay() : playTrackList(data.popularTracks, idx)
                }
                className={`group flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                  active ? 'bg-white/15' : 'hover:bg-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-4 text-[11px] font-mono-tabular text-zinc-400 text-right shrink-0">
                    {active && isPlaying ? (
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
                    onClick={() => playNext(tr.id, tr)}
                    aria-label={`Play ${tr.title} next`}
                    title="Play next"
                    className="p-1 rounded text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-white"
                  >
                    <CornerDownRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addToQueue(tr.id, tr)}
                    aria-label={`Queue ${tr.title}`}
                    title="Add to queue"
                    className="p-1 rounded text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-white"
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
          {data.releases.length} releases
        </span>
      </div>

      <div className="flex-1 overflow-y-auto vybe-scroll pr-1">
        {data.releases.length === 0 ? (
          <div className="py-6 flex flex-col items-center justify-center text-xs text-zinc-400">
            <Disc3 className="w-5 h-5 mb-1.5 opacity-60" />
            <span>
              {data.hasTrack
                ? 'No Spotify releases loaded.'
                : 'Play a song to view discography.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {data.releases.slice(0, 12).map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => navigateTo('album', { albumId: rel.id })}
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
