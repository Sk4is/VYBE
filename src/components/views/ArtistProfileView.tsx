import {
  AlertTriangle,
  ArrowLeft,
  Disc3,
  ExternalLink,
  Film,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useVybe } from '../../context/VybeContext';
import {
  fetchArtistMusicVideos,
  fetchArtistProfile,
} from '../../services/metadataService';
import { formatTime } from '../../services/musicProvider';
import { resolvePlayableTrack } from '../../services/musicSearchService';
import { ArtistCollaboration, ArtistProfileData, Track } from '../../types/music';
import { AddToPlaylistButton } from '../AddToPlaylistButton';
import { ArtworkImage } from '../ArtworkImage';

function formatViewCount(views?: number | null): string | null {
  if (!views || !Number.isFinite(views) || views <= 0) return null;
  if (views >= 1_000_000_000) {
    return `${(views / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B YouTube views`;
  }
  if (views >= 1_000_000) {
    return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, '')}M YouTube views`;
  }
  if (views >= 1_000) {
    return `${(views / 1_000).toFixed(1).replace(/\.0$/, '')}K YouTube views`;
  }
  return `${views.toLocaleString()} YouTube views`;
}

function toSafeImageSrc(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('https://')) {
    return `/api/thumbnail?url=${encodeURIComponent(url)}`;
  }
  return url;
}

export function ArtistProfileView() {
  const {
    selectedArtistId,
    selectedArtistName,
    artists,
    albums,
    tracks,
    getArtistById,
    registerTracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    addToQueue,
    isFavoriteTrack,
    toggleFavoriteTrack,
    navigateTo,
    goBack,
    settings,
    youtubeConfigured,
    resolvingTrackId,
  } = useVybe();

  const demoArtist = selectedArtistId ? getArtistById(selectedArtistId) : undefined;
  const resolvedArtistName =
    selectedArtistName?.trim() ||
    demoArtist?.name ||
    currentTrack.artistName ||
    artists[0].name;

  const isLocalDemoOnly = Boolean(
    demoArtist &&
      (!selectedArtistName ||
        selectedArtistName.trim().toLowerCase() === demoArtist.name.toLowerCase())
  );

  const [loading, setLoading] = useState(!isLocalDemoOnly);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ArtistProfileData | null>(null);
  const [matchingCollabId, setMatchingCollabId] = useState<string | null>(null);
  const [collabError, setCollabError] = useState<{
    message: string;
    searchUrl: string;
  } | null>(null);
  const [loadingMusicVideos, setLoadingMusicVideos] = useState(false);
  const [musicVideosError, setMusicVideosError] = useState<string | null>(null);

  useEffect(() => {
    if (isLocalDemoOnly) {
      setLoading(false);
      setError(null);
      setProfile(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setCollabError(null);
    setMusicVideosError(null);

    const mbArtistId =
      selectedArtistId && !demoArtist ? selectedArtistId : undefined;

    fetchArtistProfile(resolvedArtistName, mbArtistId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const toRegister = [...data.popularTracks, ...data.musicVideos];
        if (toRegister.length > 0) {
          registerTracks(toRegister);
        }
        setProfile(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load artist profile right now.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    isLocalDemoOnly,
    resolvedArtistName,
    selectedArtistId,
    demoArtist,
    registerTracks,
  ]);

  const handleLoadMusicVideos = async () => {
    if (!profile || loadingMusicVideos) return;
    setLoadingMusicVideos(true);
    setMusicVideosError(null);
    try {
      const mvs = await fetchArtistMusicVideos(profile.name);
      if (mvs.length > 0) {
        registerTracks(mvs);
        setProfile((prev) => (prev ? { ...prev, musicVideos: mvs } : prev));
      } else {
        setMusicVideosError(`No official music videos found for ${profile.name}.`);
      }
    } catch (err) {
      setMusicVideosError(
        err instanceof Error
          ? err.message
          : 'Unable to load music videos right now.'
      );
    } finally {
      setLoadingMusicVideos(false);
    }
  };

  const handlePlayCollaboration = async (collab: ArtistCollaboration) => {
    setMatchingCollabId(collab.id);
    setCollabError(null);

    try {
      const res = await resolvePlayableTrack({
        title: collab.title,
        artistName: collab.artistCredit,
        duration: collab.duration,
        recordingId: collab.recordingId,
        releaseDate: collab.releaseDate,
        featuredArtists: collab.partnerArtists,
      });

      if (!res.ok || !res.track) {
        setCollabError({
          message:
            res.message ||
            `No embeddable YouTube playback found for "${collab.title}".`,
          searchUrl: res.externalSearchUrl,
        });
        return;
      }

      const enriched: Track = {
        ...res.track,
        musicBrainz: {
          recordingId: collab.recordingId,
          artistId: profile?.artistId || undefined,
          confidence: 'high',
        },
        metadataStatus: 'verified',
      };

      registerTracks([enriched], true);
      playTrack(enriched.id, undefined, enriched);
    } finally {
      setMatchingCollabId(null);
    }
  };

  if (isLocalDemoOnly && demoArtist) {
    const artistAlbums = albums.filter((a) => a.artistId === demoArtist.id);
    const artistTracks = tracks.filter((t) => t.artistId === demoArtist.id);

    return (
      <motion.div
        initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
      >
        <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={goBack}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row gap-6 items-start md:items-center">
            <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25 shadow-2xl">
              <ArtworkImage
                src={demoArtist.artwork}
                alt={`${demoArtist.name} artwork`}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-zinc-400">
                Demonstration Artist Profile
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight">
                {demoArtist.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-400">
                <span>{demoArtist.origin}</span>
                <span aria-hidden="true">·</span>
                <span>{demoArtist.activeYears}</span>
                <span aria-hidden="true">·</span>
                <span>{demoArtist.genres.join(', ')}</span>
              </div>

              <p className="mt-3 text-sm text-zinc-200 leading-relaxed max-w-2xl">
                {demoArtist.bio}
              </p>

              {artistTracks.length > 0 && (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() =>
                      playTrack(
                        artistTracks[0].id,
                        artistTracks.map((t) => t.id)
                      )
                    }
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95"
                    style={{
                      backgroundColor: 'rgb(var(--vybe-primary))',
                    }}
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Play Artist Mix</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <h2 className="font-display text-lg font-semibold text-white mb-3">
              Popular Tracks
            </h2>
            <div className="space-y-1">
              {artistTracks.map((track, idx) => {
                const isActive = currentTrack.id === track.id;
                const liked = isFavoriteTrack(track.id);

                return (
                  <div
                    key={track.id}
                    onClick={() =>
                      isActive
                        ? togglePlay()
                        : playTrack(
                            track.id,
                            artistTracks.map((t) => t.id)
                          )
                    }
                    className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                      isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400">
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                        <ArtworkImage
                          src={track.artwork}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {track.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {track.albumTitle}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFavoriteTrack(track.id)}
                        aria-label="Toggle favorite"
                        className={`p-1.5 rounded-lg ${
                          liked ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
                      </button>
                      <AddToPlaylistButton trackId={track.id} compact />
                      <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
                        {formatTime(track.duration)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="font-display text-lg font-semibold text-white mb-4">
              Albums
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {artistAlbums.map((album) => (
                <button
                  key={album.id}
                  type="button"
                  onClick={() => navigateTo('album', { albumId: album.id })}
                  className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                >
                  <div className="aspect-square rounded-xl overflow-hidden mb-3">
                    <ArtworkImage
                      src={album.artwork}
                      alt={album.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <p className="font-display text-sm font-semibold text-white truncate">
                    {album.title}
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {album.year} · {album.trackIds.length} tracks
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={settings.reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="w-full h-full min-h-0 overflow-y-auto vybe-scroll px-4 sm:px-8 pt-[max(68px,8.5vh)] pb-[clamp(144px,19vh,184px)]"
    >
      <div className="max-w-5xl mx-auto vybe-glass rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          {profile?.imageSource && (
            <span className="text-[11px] text-zinc-400">
              Metadata: MusicBrainz{profile.bioSource ? ` & ${profile.bioSource}` : ''}
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-20 flex flex-col items-center gap-3 text-zinc-300">
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Loading profile for {resolvedArtistName}...</p>
          </div>
        ) : error || !profile ? (
          <div className="py-14 flex flex-col items-center gap-3 text-center text-zinc-300">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
            <p className="text-sm">
              {error || `Unable to load verified artist profile for ${resolvedArtistName}.`}
            </p>
          </div>
        ) : (
          <>
            {/* Artist Hero */}
            <div className="flex flex-col md:flex-row gap-6 items-start md:items-center border-b border-white/10 pb-7">
              <div
                className="w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 ring-1 ring-white/25"
                style={{
                  boxShadow:
                    '0 22px 54px -12px rgba(0,0,0,0.75), 0 0 44px -10px rgba(var(--vybe-glow), 0.36)',
                }}
              >
                <ArtworkImage
                  src={toSafeImageSrc(profile.image)}
                  alt={`${profile.name}`}
                  fallbackLabel={profile.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-zinc-400">
                  Artist Profile
                  {profile.disambiguation ? ` · ${profile.disambiguation}` : ''}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white mt-1 tracking-tight text-balance">
                  {profile.name}
                </h1>

                {(profile.origin ||
                  profile.activeYears ||
                  profile.genres.length > 0) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
                    {profile.origin && <span>{profile.origin}</span>}
                    {profile.origin && profile.activeYears && (
                      <span aria-hidden="true" className="text-zinc-500">
                        ·
                      </span>
                    )}
                    {profile.activeYears && (
                      <span className="tabular-nums">{profile.activeYears}</span>
                    )}
                    {profile.genres.length > 0 && (
                      <>
                        {(profile.origin || profile.activeYears) && (
                          <span aria-hidden="true" className="text-zinc-500">
                            ·
                          </span>
                        )}
                        <span className="text-zinc-300/90">
                          {profile.genres.join(', ')}
                        </span>
                      </>
                    )}
                  </div>
                )}

                {profile.bio && (
                  <p className="mt-3 text-sm text-zinc-200/95 leading-relaxed max-w-2xl">
                    {profile.bio}
                  </p>
                )}

                {profile.popularTracks.length > 0 && (
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        playTrack(
                          profile.popularTracks[0].id,
                          profile.popularTracks.map((t) => t.id),
                          profile.popularTracks[0]
                        )
                      }
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white transition-transform active:scale-95"
                      style={{
                        backgroundColor: 'rgb(var(--vybe-primary))',
                        boxShadow: '0 8px 24px -4px rgba(var(--vybe-glow), 0.45)',
                      }}
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>Play Popular Tracks</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Popular Tracks */}
            {profile.popularTracks.length > 0 && (
              <section>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Popular Tracks
                  </h2>
                  <span className="text-xs text-zinc-400">
                    {profile.popularityBasis === 'youtube-views'
                      ? 'Ranked by YouTube video views'
                      : profile.popularityBasis === 'musicbrainz-recordings'
                        ? 'MusicBrainz catalog · Resolves playback on click'
                        : 'Discography recordings'}
                  </span>
                </div>

                <div className="space-y-1">
                  {profile.popularTracks.map((track, idx) => {
                    const isActive = currentTrack.id === track.id;
                    const isResolving = resolvingTrackId === track.id;
                    const liked = isFavoriteTrack(track.id);
                    const viewsLabel = formatViewCount(track.youtubeViewCount);

                    return (
                      <div
                        key={track.id}
                        onClick={() =>
                          isActive
                            ? togglePlay()
                            : playTrack(
                                track.id,
                                profile.popularTracks.map((t) => t.id),
                                track
                              )
                        }
                        className={`group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                          isActive ? 'bg-white/15' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-center text-xs font-mono-tabular text-zinc-400 shrink-0">
                            {isResolving ? (
                              <Loader2 className="w-3.5 h-3.5 text-white animate-spin mx-auto" />
                            ) : isActive && isPlaying ? (
                              <Pause className="w-3.5 h-3.5 text-white mx-auto" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                            <ArtworkImage
                              src={track.artwork}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {track.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {track.featuredArtists && track.featuredArtists.length > 0
                                ? `${track.artistName} ft. ${track.featuredArtists.join(', ')}`
                                : track.artistName}
                              {viewsLabel ? ` · ${viewsLabel}` : ''}
                            </p>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleFavoriteTrack(track.id, track)}
                            aria-label="Toggle favorite"
                            className={`p-1.5 rounded-lg ${
                              liked ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => addToQueue(track.id, track)}
                            aria-label={`Add ${track.title} to queue`}
                            title="Add to queue"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>
                          <AddToPlaylistButton
                            trackId={track.id}
                            trackObj={track}
                            compact
                          />
                          <span className="text-xs font-mono-tabular text-zinc-400 w-11 text-right">
                            {formatTime(track.duration)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Studio Albums */}
            {profile.albums.length > 0 && (
              <section>
                <div className="flex items-baseline justify-between gap-2 mb-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Albums
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Click an album for verified tracklist
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {profile.albums.map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => navigateTo('mb-album', { mbReleaseId: alb.id })}
                      className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-zinc-900">
                        <ArtworkImage
                          src={toSafeImageSrc(alb.artwork)}
                          alt={alb.title}
                          fallbackLabel={alb.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="font-display text-sm font-semibold text-white truncate">
                        {alb.title}
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                        {alb.releaseDate ? alb.releaseDate.slice(0, 4) : 'Album'}
                        {alb.releaseDate ? ` · ${alb.releaseDate}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* EPs */}
            {profile.eps.length > 0 && (
              <section>
                <div className="flex items-baseline justify-between gap-2 mb-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    EPs
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Click an EP for verified tracklist
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {profile.eps.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => navigateTo('mb-album', { mbReleaseId: rel.id })}
                      className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-zinc-900">
                        <ArtworkImage
                          src={toSafeImageSrc(rel.artwork)}
                          alt={rel.title}
                          fallbackLabel={rel.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="font-display text-sm font-semibold text-white truncate">
                        {rel.title}
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                        EP{rel.releaseDate ? ` · ${rel.releaseDate}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Singles */}
            {profile.singles.length > 0 && (
              <section>
                <div className="flex items-baseline justify-between gap-2 mb-4">
                  <h2 className="font-display text-lg font-semibold text-white">
                    Singles
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Click a single for verified tracklist
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {profile.singles.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => navigateTo('mb-album', { mbReleaseId: rel.id })}
                      className="group text-left p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-zinc-900">
                        <ArtworkImage
                          src={toSafeImageSrc(rel.artwork)}
                          alt={rel.title}
                          fallbackLabel={rel.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <p className="font-display text-sm font-semibold text-white truncate">
                        {rel.title}
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                        Single{rel.releaseDate ? ` · ${rel.releaseDate}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Verified Collaborations */}
            {profile.collaborations.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-zinc-300" />
                  <h2 className="font-display text-lg font-semibold text-white">
                    Collaborations &amp; Featured Appearances
                  </h2>
                </div>

                {collabError && (
                  <div className="mb-3 rounded-2xl p-3 bg-amber-500/15 border border-amber-400/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>{collabError.message}</span>
                    </div>
                    <a
                      href={collabError.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Search on YouTube</span>
                    </a>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {profile.collaborations.map((collab) => {
                    const isMatching = matchingCollabId === collab.id;
                    return (
                      <div
                        key={collab.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-2xl vybe-glass-subtle hover:bg-white/10 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handlePlayCollaboration(collab)}
                          disabled={matchingCollabId !== null}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left disabled:opacity-60"
                        >
                          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                            {isMatching ? (
                              <Loader2 className="w-4 h-4 text-white animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {collab.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {collab.artistCredit}
                              {collab.releaseDate
                                ? ` · ${collab.releaseDate.slice(0, 4)}`
                                : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {collab.partnerArtists.slice(0, 1).map((partner) => (
                            <button
                              key={partner}
                              type="button"
                              onClick={() =>
                                navigateTo('artist', { artistName: partner })
                              }
                              className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-zinc-200 bg-white/10 hover:bg-white/20 transition-colors max-w-[120px] truncate"
                              title={`Open ${partner} profile`}
                            >
                              {partner}
                            </button>
                          ))}
                          {collab.duration > 0 && (
                            <span className="text-xs font-mono-tabular text-zinc-400 w-10 text-right">
                              {formatTime(collab.duration)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Official & Publisher Music Videos (only populated from cache or explicit user request) */}
            {(profile.musicVideos.length > 0 || youtubeConfigured) && (
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Film className="w-4 h-4 text-zinc-300" />
                    <h2 className="font-display text-lg font-semibold text-white">
                      Music Videos
                    </h2>
                  </div>
                  {profile.musicVideos.length > 0 ? (
                    <span className="text-xs text-zinc-400">
                      Artist &amp; official publisher channels
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleLoadMusicVideos}
                      disabled={loadingMusicVideos}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 disabled:opacity-50 transition-colors"
                    >
                      {loadingMusicVideos ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Film className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {loadingMusicVideos ? 'Loading Videos...' : 'Load Music Videos'}
                      </span>
                    </button>
                  )}
                </div>

                {musicVideosError && (
                  <p className="text-xs text-amber-200 mb-3">{musicVideosError}</p>
                )}

                {profile.musicVideos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {profile.musicVideos.map((mv) => {
                      const isActive = currentTrack.id === mv.id;
                      const liked = isFavoriteTrack(mv.id);
                      const viewsLabel = formatViewCount(mv.youtubeViewCount);

                      return (
                        <div
                          key={mv.id}
                          className={`group rounded-2xl p-3 vybe-glass-subtle transition-colors ${
                            isActive ? 'bg-white/15 ring-1 ring-white/25' : 'hover:bg-white/10'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              isActive
                                ? togglePlay()
                                : playTrack(
                                    mv.id,
                                    profile.musicVideos.map((v) => v.id),
                                    mv
                                  )
                            }
                            className="w-full text-left"
                          >
                            <div className="relative aspect-video rounded-xl overflow-hidden bg-zinc-900 mb-3">
                              <ArtworkImage
                                src={mv.artwork}
                                alt={mv.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-black/25 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                                <div className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/25 flex items-center justify-center">
                                  {isActive && isPlaying ? (
                                    <Pause className="w-4 h-4 text-white" />
                                  ) : (
                                    <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                  )}
                                </div>
                              </div>
                              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono-tabular text-zinc-100">
                                {formatTime(mv.duration)}
                              </span>
                            </div>

                            <p className="font-display text-sm font-semibold text-white truncate">
                              {mv.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate mt-0.5">
                              {mv.originalChannel || mv.artistName}
                              {viewsLabel ? ` · ${viewsLabel}` : ''}
                            </p>
                          </button>

                          <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => toggleFavoriteTrack(mv.id, mv)}
                              aria-label="Toggle favorite"
                              className={`p-1.5 rounded-lg ${
                                liked ? 'text-rose-400' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => addToQueue(mv.id, mv)}
                              aria-label={`Add ${mv.title} to queue`}
                              title="Add to queue"
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
                            >
                              <ListPlus className="w-4 h-4" />
                            </button>
                            <AddToPlaylistButton
                              trackId={mv.id}
                              trackObj={mv}
                              compact
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {profile.popularTracks.length === 0 &&
              profile.musicVideos.length === 0 &&
              profile.albums.length === 0 &&
              profile.eps.length === 0 &&
              profile.singles.length === 0 &&
              profile.collaborations.length === 0 && (
                <div className="py-12 flex flex-col items-center gap-2 text-center text-zinc-400">
                  <Disc3 className="w-7 h-7 opacity-60" />
                  <p className="text-sm">
                    No verified discography or YouTube tracks found for {profile.name}.
                  </p>
                </div>
              )}
          </>
        )}
      </div>
    </motion.div>
  );
}
