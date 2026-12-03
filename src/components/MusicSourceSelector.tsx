import { Upload } from 'lucide-react';
import { useRef } from 'react';
import { useVybe } from '../context/VybeContext';
import { getRegisteredProviders } from '../services/musicProvider';
import { MusicSourceFilter } from '../types/music';

const SOURCE_TABS: { id: MusicSourceFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'local-demo', label: 'Local & Demo' },
];

export function MusicSourceSelector() {
  const {
    settings,
    updateSettings,
    youtubeConfigured,
    playLocalMediaFile,
    localAudioTracks,
    playTrack,
    currentTrack,
  } = useVybe();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const providers = getRegisteredProviders(youtubeConfigured);

  return (
    <aside
      aria-label="Music sources"
      className="w-full h-full vybe-glass-floating rounded-3xl p-3.5 flex flex-col gap-3 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xs font-semibold text-white tracking-wide">
            Music Sources
          </h2>
          <p className="text-[11px] text-zinc-400">
            Select active discovery source
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,video/*"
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
          title="Load local audio or video file"
          className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 transition-colors shrink-0"
        >
          <Upload className="w-3 h-3" />
          <span>Local</span>
        </button>
      </div>

      {/* Active Source Filter */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/[0.08]">
        {SOURCE_TABS.map((tab) => {
          const active = settings.activeMusicSource === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => updateSettings({ activeMusicSource: tab.id })}
              className={`py-1 rounded-lg text-[11px] font-medium transition-colors truncate ${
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
          return (
            <div
              key={provider.id}
              className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.07] space-y-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-white truncate">
                  {provider.name}
                </span>
                <span
                  className={`text-[10px] font-medium shrink-0 ${
                    connected ? 'text-emerald-300' : 'text-zinc-400'
                  }`}
                >
                  {connected ? 'Active' : 'Not Connected'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                {provider.description}
              </p>
            </div>
          );
        })}

        {localAudioTracks.length > 0 && (
          <div className="pt-1 border-t border-white/10 space-y-1">
            <p className="text-[10px] uppercase tracking-wider text-zinc-400 px-1">
              Uploaded Local Files
            </p>
            {localAudioTracks.map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => playTrack(tr.id, undefined, tr)}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs truncate transition-colors ${
                  currentTrack.id === tr.id
                    ? 'bg-white/20 text-white'
                    : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                {tr.title}
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
