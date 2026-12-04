import { Check, Disc3, Eye, Sparkles } from 'lucide-react';
import { useVybe } from '../context/VybeContext';
import { LAYOUT_PRESETS, PLAYBACK_BAR_PRESETS } from '../data/layoutPresets';
import { useTranslation } from '../i18n/useTranslation';
import { LayoutPresetId } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

export function LayoutPresetMiniPreview({
  presetId,
  compact = true,
}: {
  presetId: LayoutPresetId;
  compact?: boolean;
}) {
  const { currentTrack, activePalette } = useVybe();
  const artwork = currentTrack?.artwork || '';
  const [pr, pg, pb] = activePalette.primary;
  const [ar, ag, ab] = activePalette.accent;
  const [gr, gg, gb] = activePalette.glow;

  const boxHeight = compact ? 'h-24' : 'h-56 sm:h-64';
  const trackTitle = currentTrack?.title || 'Ambient Horizon';
  const artistName = currentTrack?.artistName || 'Spotify Catalog';

  const bgGradient =
    presetId === 'nocturne'
      ? `radial-gradient(ellipse at 50% 42%, rgba(${gr},${gg},${gb},0.22) 0%, rgba(5,6,11,0.96) 72%)`
      : presetId === 'aether'
        ? `radial-gradient(ellipse at 50% 45%, rgba(${gr},${gg},${gb},0.34) 0%, rgba(${pr},${pg},${pb},0.16) 45%, #090b12 100%)`
        : `radial-gradient(ellipse at 30% 30%, rgba(${pr},${pg},${pb},0.32) 0%, transparent 60%), radial-gradient(ellipse at 75% 65%, rgba(${gr},${gg},${gb},0.25) 0%, #070910 100%)`;

  const ArtworkTile = ({
    className = '',
    rounded = 'rounded-md',
  }: {
    className?: string;
    rounded?: string;
  }) => (
    <div
      className={`overflow-hidden bg-white/10 border border-white/20 flex items-center justify-center ${rounded} ${className}`}
    >
      {artwork ? (
        <ArtworkImage
          src={artwork}
          alt={trackTitle}
          className="w-full h-full object-cover"
        />
      ) : (
        <Disc3 className="w-4 h-4 text-zinc-300/70" />
      )}
    </div>
  );

  return (
    <div
      className={`relative w-full ${boxHeight} rounded-xl overflow-hidden border border-white/12 select-none`}
      style={{ background: bgGradient }}
    >
      {/* Subtle blurred artwork glow */}
      {artwork && (
        <img
          src={artwork}
          alt=""
          aria-hidden="true"
          className={`absolute inset-0 w-full h-full object-cover blur-2xl scale-125 pointer-events-none ${
            presetId === 'nocturne' ? 'opacity-15' : 'opacity-25'
          }`}
        />
      )}

      {/* Layout-specific structural stage preview */}
      {presetId === 'cinematic-minimal' && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between items-center">
          <div className="text-center">
            <div
              className={`font-clock tracking-wider text-white/85 leading-none ${
                compact ? 'text-sm' : 'text-3xl font-light'
              }`}
            >
              10:42
            </div>
            {!compact && (
              <div className="text-[9px] uppercase tracking-[0.22em] text-zinc-300/70 mt-0.5">
                {trackTitle} · {artistName}
              </div>
            )}
          </div>

          <div className="relative flex items-center justify-center w-full">
            <div
              className={`absolute left-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-white/10 border border-white/15 backdrop-blur-sm ${
                compact ? 'w-7 h-10' : 'w-20 h-28 p-2 space-y-1.5'
              }`}
            >
              {!compact && (
                <>
                  <div className="h-1.5 w-10 rounded bg-white/30" />
                  <div className="h-1 w-14 rounded bg-white/15" />
                  <div className="h-1 w-12 rounded bg-white/15" />
                  <div className="h-1 w-13 rounded bg-white/15" />
                </>
              )}
            </div>

            <div className="flex items-center justify-center -space-x-2">
              <div
                className={`rounded-md bg-white/10 border border-white/15 opacity-55 -rotate-6 ${
                  compact ? 'w-6 h-6' : 'w-14 h-14'
                }`}
              />
              <ArtworkTile
                className={compact ? 'w-9 h-9 z-10 shadow-lg' : 'w-20 h-20 z-10 shadow-2xl'}
                rounded="rounded-lg"
              />
              <div
                className={`rounded-md bg-white/10 border border-white/15 opacity-55 rotate-6 ${
                  compact ? 'w-6 h-6' : 'w-14 h-14'
                }`}
              />
            </div>
          </div>

          <div
            className={`rounded-full bg-black/45 border border-white/20 backdrop-blur-md ${
              compact ? 'w-2/3 h-2.5' : 'w-3/5 h-5 flex items-center justify-center px-3'
            }`}
          >
            {!compact && <div className="h-1 w-16 rounded-full bg-white/35" />}
          </div>
        </div>
      )}

      {(presetId === 'aether' || presetId === 'ultra-minimal') && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between items-center">
          <div
            className={`font-clock tracking-[0.14em] text-white/75 leading-none ${
              compact ? 'text-xs' : 'text-2xl font-extralight'
            }`}
          >
            10:42
          </div>

          <div className="relative w-full flex items-center justify-center">
            {presetId === 'aether' && (
              <div
                className={`absolute left-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-white/[0.06] border border-white/10 ${
                  compact ? 'w-5 h-9' : 'w-16 h-24 p-2 space-y-1.5'
                }`}
              >
                {!compact && (
                  <>
                    <div className="h-1 w-8 rounded bg-white/25" />
                    <div className="h-1 w-10 rounded bg-white/12" />
                  </>
                )}
              </div>
            )}

            <div className="flex flex-col items-center gap-1">
              <ArtworkTile
                className={
                  compact
                    ? 'w-9 h-9 shadow-[0_0_18px_rgba(255,255,255,0.2)]'
                    : 'w-24 h-24 shadow-2xl'
                }
                rounded="rounded-xl"
              />
              {!compact && (
                <div className="text-center mt-1">
                  <div className="text-xs font-light text-white/95">
                    {trackTitle}
                  </div>
                  <div className="text-[10px] text-zinc-300/70">
                    {artistName}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className={`rounded-full ${
              presetId === 'ultra-minimal'
                ? 'bg-transparent border border-dashed border-white/25'
                : 'bg-white/12 border border-white/20 backdrop-blur-md'
            } ${compact ? 'w-1/2 h-2' : 'w-1/2 h-4'}`}
          />
        </div>
      )}

      {presetId === 'nocturne' && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div
              className={`font-clock-serif text-white/85 leading-none ${
                compact ? 'text-xs' : 'text-xl'
              }`}
            >
              22:42
            </div>
            {!compact && (
              <div className="font-clock-mono text-[9px] text-zinc-400 tracking-widest">
                01 / 08
              </div>
            )}
          </div>

          <div className="relative flex items-center justify-center w-full">
            <div className="flex flex-col items-center">
              <div className="relative p-1">
                <span className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-white/50" />
                <span className="absolute top-0 right-0 w-1.5 h-1.5 border-t border-r border-white/50" />
                <span className="absolute bottom-0 left-0 w-1.5 h-1.5 border-b border-l border-white/50" />
                <span className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-white/50" />
                <ArtworkTile
                  className={compact ? 'w-8 h-8' : 'w-20 h-20'}
                  rounded="rounded-sm"
                />
              </div>
              {!compact && (
                <div className="w-28 mt-1.5 space-y-0.5">
                  <div
                    className="h-px w-full"
                    style={{ backgroundColor: `rgb(${ar},${ag},${ab})` }}
                  />
                  <div className="font-clock-serif text-xs text-white truncate">
                    {trackTitle}
                  </div>
                  <div className="text-[8px] uppercase tracking-[0.2em] text-zinc-400 truncate">
                    {artistName}
                  </div>
                </div>
              )}
            </div>

            <div
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-black/50 border border-white/12 ${
                compact ? 'w-6 h-10' : 'w-20 h-28 p-2 space-y-1.5'
              }`}
            >
              {!compact && (
                <>
                  <div className="h-1.5 w-10 rounded bg-white/30" />
                  <div className="h-1 w-14 rounded bg-white/15" />
                  <div className="h-1 w-12 rounded bg-white/15" />
                </>
              )}
            </div>
          </div>

          <div
            className={`mx-auto rounded-md bg-black/70 border border-white/20 ${
              compact ? 'w-4/5 h-2.5' : 'w-4/5 h-5'
            }`}
          />
        </div>
      )}

      {presetId === 'orbit-player' && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between">
          <div
            className={`font-clock text-white/80 leading-none ${
              compact ? 'text-[10px]' : 'text-lg'
            }`}
          >
            10:42
          </div>

          <div className="relative flex items-center justify-center flex-1">
            <div
              className={`relative rounded-full border border-white/15 flex items-center justify-center ${
                compact ? 'w-12 h-12' : 'w-32 h-32'
              }`}
            >
              <ArtworkTile
                className={compact ? 'w-7 h-7' : 'w-16 h-16'}
                rounded="rounded-full"
              />
              {[0, 60, 120, 180, 240, 300].map((deg) => (
                <span
                  key={deg}
                  className={`absolute rounded-full bg-white/35 border border-white/40 ${
                    compact ? 'w-1.5 h-1.5' : 'w-3.5 h-3.5'
                  }`}
                  style={{
                    transform: `rotate(${deg}deg) translateY(${compact ? -23 : -60}px)`,
                  }}
                />
              ))}
            </div>

            <div
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-white/10 border border-white/15 ${
                compact ? 'w-5 h-9' : 'w-16 h-24'
              }`}
            />
          </div>

          <div
            className={`mx-auto rounded-full bg-black/45 border border-white/20 ${
              compact ? 'w-3/5 h-2' : 'w-3/5 h-4'
            }`}
          />
        </div>
      )}

      {presetId === 'floating-studio' && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between gap-1.5">
          <div className="flex-1 grid grid-cols-12 gap-1.5 items-center">
            <div className="col-span-3 h-full flex flex-col gap-1 justify-center">
              <div className="h-3 rounded bg-white/10 border border-white/15" />
              <div className="flex-1 rounded bg-white/10 border border-white/15" />
            </div>
            <div className="col-span-6 flex flex-col items-center justify-center gap-1">
              <ArtworkTile
                className={compact ? 'w-8 h-8' : 'w-20 h-20'}
                rounded="rounded-lg"
              />
              {!compact && (
                <span className="text-[10px] text-white/85 truncate max-w-full">
                  {trackTitle}
                </span>
              )}
            </div>
            <div className="col-span-3 h-full rounded-lg bg-white/[0.08] border border-white/15 p-1.5 flex flex-col justify-center gap-1">
              <div className="h-1 w-full rounded bg-white/35" />
              <div className="h-1 w-4/5 rounded bg-white/20" />
              <div className="h-1 w-5/6 rounded bg-white/15" />
            </div>
          </div>

          <div
            className={`mx-auto rounded-xl bg-black/45 border border-white/20 ${
              compact ? 'w-2/3 h-2.5' : 'w-2/3 h-4'
            }`}
          />
        </div>
      )}

      {presetId === 'music-hub' && (
        <div className="relative z-10 w-full h-full p-2.5 flex flex-col justify-between gap-1.5">
          <div className="flex-1 grid grid-cols-12 gap-1.5 items-center">
            <div className="col-span-3 h-full rounded-lg bg-white/[0.08] border border-white/15 p-1 flex flex-col justify-between">
              <div className="h-2 w-full rounded bg-white/25" />
              <ArtworkTile
                className={compact ? 'w-5 h-5 mx-auto' : 'w-10 h-10 mx-auto'}
                rounded="rounded-md"
              />
            </div>
            <div className="col-span-6 h-full rounded-lg bg-white/[0.08] border border-white/15 p-1.5 grid grid-cols-2 gap-1">
              <div className="rounded bg-white/15" />
              <div className="rounded bg-white/10" />
              <div className="rounded bg-white/10" />
              <div className="rounded bg-white/15" />
            </div>
            <div className="col-span-3 h-full rounded-lg bg-white/[0.08] border border-white/15 p-1 flex flex-col gap-1 justify-center">
              <div className="h-1 w-full rounded bg-white/25" />
              <div className="h-1 w-4/5 rounded bg-white/15" />
            </div>
          </div>

          <div
            className={`mx-auto rounded-lg bg-black/40 border border-white/15 ${
              compact ? 'w-2/3 h-2' : 'w-2/3 h-4'
            }`}
          />
        </div>
      )}
    </div>
  );
}

export function InteractiveLayoutPreviewStage({
  inspectedPresetId,
  activePresetId,
  onApply,
  onCancel,
  onInspectFullStage,
}: {
  inspectedPresetId: LayoutPresetId;
  activePresetId: LayoutPresetId;
  onApply: (presetId: LayoutPresetId) => void;
  onCancel: () => void;
  onInspectFullStage: (presetId: LayoutPresetId) => void;
}) {
  const { t, presetCopy, barPresetCopy } = useTranslation();
  const meta =
    LAYOUT_PRESETS.find((p) => p.id === inspectedPresetId) ?? LAYOUT_PRESETS[0];
  const barMeta =
    PLAYBACK_BAR_PRESETS.find((b) => b.id === meta.defaultBarPreset) ??
    PLAYBACK_BAR_PRESETS[3];
  const localizedPreset = presetCopy(meta.id);
  const localizedBar = barPresetCopy(barMeta.id);
  const isAlreadyActive = inspectedPresetId === activePresetId;

  return (
    <div
      data-testid="interactive-layout-preview"
      className="rounded-2xl border border-white/15 bg-white/[0.03] p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] uppercase tracking-widest text-zinc-400">
              {t('layout.previewTitle')}
            </span>
            <span className="text-sm font-semibold text-white">
              {localizedPreset.name}
            </span>
            {isAlreadyActive ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                {t('common.active')}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                {t('nav.previewingPreset')}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            {localizedPreset.tagline} ·{' '}
            {t('layout.defaultBar', { bar: localizedBar.name })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onInspectFullStage(inspectedPresetId)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-100 hover:bg-white/15 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t('layout.inspectFullStage')}</span>
          </button>

          {!isAlreadyActive && (
            <>
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-1.5 rounded-xl text-xs font-medium vybe-glass-subtle text-zinc-300 hover:bg-white/15 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => onApply(inspectedPresetId)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t('layout.applyPreset')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <LayoutPresetMiniPreview presetId={inspectedPresetId} compact={false} />

      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
          <span>{localizedPreset.subtitle}</span>
        </span>
      </div>
    </div>
  );
}
