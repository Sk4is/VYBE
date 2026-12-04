import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TranslationKey } from '../i18n/translations';
import { useTranslation } from '../i18n/useTranslation';
import {
  getDefaultSortDirection,
  PlaylistSortDirection,
  PlaylistSortField,
  PlaylistSortPreference,
  selectPlaylistSortField,
  togglePlaylistSortDirection,
} from '../utils/playlistSort';

interface PlaylistSortControlProps {
  preference: PlaylistSortPreference;
  onChange: (next: PlaylistSortPreference) => void;
  showReorderHint?: boolean;
}

const SORT_OPTIONS: Array<{
  field: PlaylistSortField;
  labelKey: TranslationKey;
}> = [
  { field: 'custom', labelKey: 'playlist.sortCustom' },
  { field: 'title', labelKey: 'playlist.sortTitle' },
  { field: 'artist', labelKey: 'playlist.sortArtist' },
  { field: 'album', labelKey: 'playlist.sortAlbum' },
  { field: 'addedAt', labelKey: 'playlist.sortAddedAt' },
  { field: 'duration', labelKey: 'playlist.sortDuration' },
  { field: 'releaseDate', labelKey: 'playlist.sortReleaseDate' },
];

export function PlaylistSortControl({
  preference,
  onChange,
  showReorderHint = false,
}: PlaylistSortControlProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const getDirectionLabel = (
    field: PlaylistSortField,
    direction: PlaylistSortDirection
  ): string | null => {
    if (field === 'custom') return null;
    if (field === 'addedAt' || field === 'releaseDate') {
      return direction === 'desc'
        ? t('playlist.sortDirNewest')
        : t('playlist.sortDirOldest');
    }
    if (field === 'duration') {
      return direction === 'asc'
        ? t('playlist.sortDirShortest')
        : t('playlist.sortDirLongest');
    }
    return direction === 'asc'
      ? t('playlist.sortDirAZ')
      : t('playlist.sortDirZA');
  };

  const activeOption =
    SORT_OPTIONS.find((opt) => opt.field === preference.field) ?? SORT_OPTIONS[0];
  const activeDirLabel = getDirectionLabel(
    preference.field,
    preference.direction
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1">
      <div className="min-h-[20px] flex items-center">
        {showReorderHint && preference.field !== 'custom' && (
          <p className="text-[11px] text-zinc-400">
            {t('playlist.sortCustomHint')}
          </p>
        )}
      </div>

      <div ref={containerRef} className="relative flex items-center gap-1.5 ml-auto">
        {preference.field !== 'custom' && (
          <button
            type="button"
            onClick={() => onChange(togglePlaylistSortDirection(preference))}
            title={t('playlist.sortFlipDirection')}
            aria-label={t('playlist.sortFlipDirection')}
            className="flex items-center justify-center w-8 h-8 rounded-xl vybe-glass-subtle hover:bg-white/15 text-zinc-200 hover:text-white transition-colors"
          >
            {preference.direction === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-100 transition-colors"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
          <span className="truncate max-w-[180px] sm:max-w-none">
            {t(activeOption.labelKey)}
            {activeDirLabel ? ` · ${activeDirLabel}` : ''}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {open && (
          <div
            role="menu"
            aria-label={t('playlist.sortByLabel')}
            className="absolute right-0 top-full mt-2 w-60 rounded-2xl bg-zinc-950/95 backdrop-blur-2xl border border-white/15 p-1.5 shadow-2xl z-40"
          >
            <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {t('playlist.sortByLabel')}
            </p>
            <div className="space-y-0.5">
              {SORT_OPTIONS.map((opt) => {
                const isSelected = preference.field === opt.field;
                const displayDir = isSelected
                  ? preference.direction
                  : getDefaultSortDirection(opt.field);
                const dirText = getDirectionLabel(opt.field, displayDir);
                return (
                  <button
                    key={opt.field}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onChange(selectPlaylistSortField(preference, opt.field));
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors text-left ${
                      isSelected
                        ? 'bg-white/15 text-white font-semibold'
                        : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected
                            ? 'opacity-100 text-emerald-400'
                            : 'opacity-0'
                        }`}
                      />
                      <span className="truncate">{t(opt.labelKey)}</span>
                    </span>
                    {dirText && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-mono-tabular shrink-0 ${
                          isSelected ? 'text-emerald-300' : 'text-zinc-400'
                        }`}
                      >
                        <span>{dirText}</span>
                        {isSelected &&
                          (displayDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
