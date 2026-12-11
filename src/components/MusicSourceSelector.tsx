import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { getRegisteredProviders } from '../services/musicProvider';
import { startSpotifyAuthPopup } from '../services/spotifyProvider';
import { MusicSourceFilter } from '../types/music';

export function MusicSourceSelector() {
  const {
    settings,
    updateSettings,
    spotifyStatus,
    isSpotifyPremium,
    isSpotifyFree,
    spotifySdkReady,
    refreshSpotifyStatus,
    playLocalMediaFile,
    localAudioTracks,
    playTrack,
    currentTrack,
  } = useVybe();
  const { t } = useTranslation();

  const sourceTabs: { id: MusicSourceFilter; label: string }[] = [
    { id: 'all', label: t('common.all') },
    { id: 'spotify', label: t('common.spotify') },
    { id: 'local', label: t('common.local') },
  ];

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [connectingSpotify, setConnectingSpotify] = useState(false);
  const providers = getRegisteredProviders(spotifyStatus, spotifySdkReady);

  const handleQuickConnectSpotify = async () => {
    if (connectingSpotify) return;
    setConnectingSpotify(true);
    try {
      await startSpotifyAuthPopup();
      await refreshSpotifyStatus();
    } finally {
      setConnectingSpotify(false);
    }
  };

  return (
    <aside
      aria-label={t('sources.title')}
      className="w-full h-full vybe-glass-floating rounded-3xl p-3.5 flex flex-col gap-3 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xs font-semibold text-white tracking-wide">
            {t('sources.title')}
          </h2>
          <p className="text-[11px] text-zinc-400">
            {t('sources.subtitle')}
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/mpeg,.mp3,audio/*,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) playLocalMediaFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title={t('sources.loadLocal')}
          className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 transition-colors shrink-0"
        >
          <Upload className="w-3 h-3" />
          <span>{t('common.local')}</span>
        </button>
      </div>

      {/* Active Source Filter */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/[0.08]">
        {sourceTabs.map((tab) => {
          const active = settings.activeMusicSource === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => updateSettings({ activeMusicSource: tab.id })}
              className={`py-1 px-1 rounded-lg text-[11px] font-medium transition-colors truncate ${
                active
                  ? 'bg-white/20 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Registered Source Adapters */}
      <div className="flex-1 overflow-y-auto vybe-scroll space-y-1.5 pr-0.5">
        {providers.map((provider) => {
          const connected = provider.status === 'connected';
          const canQuickConnectSpotify =
            provider.id === 'spotify' &&
            Boolean(spotifyStatus?.configured) &&
            !spotifyStatus?.authenticated;
          return (
            <div
              key={provider.id}
              className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.07] space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-white truncate">
                  {provider.name}
                  {provider.id === 'spotify' && spotifyStatus?.authenticated && (
                    <span className="text-[10px] font-normal text-zinc-400">
                      {' '}· {isSpotifyPremium ? 'Premium' : isSpotifyFree ? 'Free' : spotifyStatus.product || t('settings.freeTier')}
                    </span>
                  )}
                </span>
                {canQuickConnectSpotify ? (
                  <button
                    type="button"
                    onClick={handleQuickConnectSpotify}
                    disabled={connectingSpotify}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 disabled:opacity-50 transition-colors shrink-0"
                  >
                    {connectingSpotify
                      ? t('sources.connecting')
                      : t('player.connectShort')}
                  </button>
                ) : (
                  <span
                    className={`text-[10px] font-medium shrink-0 ${
                      provider.id === 'spotify' &&
                      (spotifyStatus?.developerModeLimited ||
                        Boolean(spotifyStatus?.apiAccessError))
                        ? 'text-amber-300'
                        : connected
                          ? 'text-emerald-300'
                          : provider.status === 'pending-configuration'
                            ? 'text-amber-300'
                            : 'text-zinc-400'
                    }`}
                  >
                    {provider.id === 'spotify' &&
                    (spotifyStatus?.developerModeLimited ||
                      Boolean(spotifyStatus?.apiAccessError))
                      ? t('account.spotifyDevModeTitle')
                      : connected
                        ? t('common.active')
                        : provider.status === 'pending-configuration'
                          ? t('sources.pendingConfig')
                          : t('sources.notConnected')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                {provider.id === 'spotify' && spotifyStatus?.apiAccessError?.message
                  ? spotifyStatus.apiAccessError.message
                  : provider.description}
              </p>
            </div>
          );
        })}

        {localAudioTracks.length > 0 && (
          <div className="pt-1 border-t border-white/10 space-y-1">
            <p className="text-[10px] uppercase tracking-wider text-zinc-400 px-1">
              {t('sources.uploadedLocal')}
            </p>
            {localAudioTracks.map((tr) => {
              const unavailable =
                tr.isPlayable === false || tr.mediaAvailable === false;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => playTrack(tr.id, undefined, tr)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs truncate transition-colors ${
                    unavailable
                      ? 'text-amber-200/75 hover:bg-amber-500/10'
                      : currentTrack?.id === tr.id
                        ? 'bg-white/20 text-white'
                        : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {tr.title}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
