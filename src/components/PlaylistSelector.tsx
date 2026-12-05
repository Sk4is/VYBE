import {
  Check,
  ChevronDown,
  Disc3,
  ListMusic,
  Search,
  User,
  X,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { PlaylistContextRef, useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistArtwork } from './PlaylistArtwork';
import {
  useMenuCoordination,
  usePortalDismissal,
  useViewportPortalPosition,
} from './PortalMenu';

export interface PlaylistSelectorItem {
  kind: 'local' | 'spotify';
  id: string;
  title: string;
  subtitle?: string;
  trackCount: number;
  artwork?: string;
  localCustomArtwork?: string | null;
  localTrackArtworks?: string[];
}

interface PlaylistSelectorProps {
  personalPlaylists: PlaylistSelectorItem[];
  spotifyPlaylists: PlaylistSelectorItem[];
  selected: PlaylistContextRef | null;
  onSelect: (next: PlaylistContextRef) => void;
}

export function PlaylistSelector({
  personalPlaylists,
  spotifyPlaylists,
  selected,
  onSelect,
}: PlaylistSelectorProps) {
  const { setMenuInteracting } = useVybe();
  const { t } = useTranslation();

  const menuId = `playlist-selector-${useId()}`;
  const listboxId = `playlist-listbox-${useId()}`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHighlightedIdx(-1);
  }, []);

  useEffect(() => {
    setMenuInteracting(open);
    return () => setMenuInteracting(false);
  }, [open, setMenuInteracting]);

  useMenuCoordination(menuId, open, closeMenu);
  usePortalDismissal({
    open,
    anchorEl: triggerRef.current,
    menuRef,
    onDismiss: closeMenu,
  });

  const allItems = useMemo(
    () => [...personalPlaylists, ...spotifyPlaylists],
    [personalPlaylists, spotifyPlaylists]
  );

  const selectedItem = useMemo(() => {
    if (!selected) return null;
    return (
      allItems.find(
        (item) => item.kind === selected.kind && item.id === selected.id
      ) ?? null
    );
  }, [allItems, selected]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredPersonal = useMemo(() => {
    if (!normalizedQuery) return personalPlaylists;
    return personalPlaylists.filter((item) =>
      item.title.toLowerCase().includes(normalizedQuery)
    );
  }, [personalPlaylists, normalizedQuery]);

  const filteredSpotify = useMemo(() => {
    if (!normalizedQuery) return spotifyPlaylists;
    return spotifyPlaylists.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        (item.subtitle || '').toLowerCase().includes(normalizedQuery)
    );
  }, [spotifyPlaylists, normalizedQuery]);

  const flattenedFiltered = useMemo(
    () => [...filteredPersonal, ...filteredSpotify],
    [filteredPersonal, filteredSpotify]
  );

  const coords = useViewportPortalPosition({
    open,
    anchorEl: triggerRef.current,
    menuRef,
    preferredWidth: 272,
    estimatedHeight: 330,
    align: 'left',
    matchAnchorWidth: true,
    recalcKey: `${open}-${filteredPersonal.length}-${filteredSpotify.length}-${query}`,
  });

  // Reset highlighted index smoothly when opening or filtering
  useEffect(() => {
    if (!open) return;
    if (flattenedFiltered.length === 0) {
      setHighlightedIdx(-1);
      return;
    }
    const activeIdx = selected
      ? flattenedFiltered.findIndex(
          (item) => item.kind === selected.kind && item.id === selected.id
        )
      : -1;
    setHighlightedIdx(activeIdx >= 0 ? activeIdx : 0);
  }, [open, flattenedFiltered, selected]);

  // Focus search input cleanly once portal mounts
  useEffect(() => {
    if (!open || !coords) return;
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, coords]);

  // Scroll highlighted option into view during keyboard navigation
  useEffect(() => {
    if (!open || highlightedIdx < 0) return;
    optionRefs.current[highlightedIdx]?.scrollIntoView({
      block: 'nearest',
    });
  }, [open, highlightedIdx]);

  const handleChoose = useCallback(
    (item: PlaylistSelectorItem) => {
      onSelect({
        kind: item.kind,
        id: item.id,
        title: item.title,
      });
      closeMenu();
      triggerRef.current?.focus({ preventScroll: true });
    },
    [onSelect, closeMenu]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }

    if (flattenedFiltered.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        prev < flattenedFiltered.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        prev > 0 ? prev - 1 : flattenedFiltered.length - 1
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIdx(flattenedFiltered.length - 1);
    } else if (e.key === 'Enter' && highlightedIdx >= 0) {
      e.preventDefault();
      const target = flattenedFiltered[highlightedIdx];
      if (target) handleChoose(target);
    }
  };

  if (allItems.length === 0) {
    return null;
  }

  const renderThumbnail = (item: PlaylistSelectorItem, sizeClass: string) => {
    if (item.kind === 'local') {
      return (
        <div
          className={`${sizeClass} rounded-lg overflow-hidden shrink-0 bg-zinc-900 ring-1 ring-white/10`}
        >
          <PlaylistArtwork
            customArtwork={item.localCustomArtwork}
            trackArtworks={item.localTrackArtworks || []}
            alt={item.title}
            className="w-full h-full"
          />
        </div>
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-lg overflow-hidden shrink-0 bg-zinc-900 ring-1 ring-white/10 flex items-center justify-center`}
      >
        {item.artwork ? (
          <ArtworkImage
            src={item.artwork}
            alt={item.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <Disc3 className="w-3.5 h-3.5 text-emerald-300" />
        )}
      </div>
    );
  };

  const renderOption = (item: PlaylistSelectorItem, flatIdx: number) => {
    const isSelected =
      selected?.kind === item.kind && selected?.id === item.id;
    const isHighlighted = highlightedIdx === flatIdx;
    return (
      <button
        key={`${item.kind}:${item.id}`}
        ref={(el) => {
          optionRefs.current[flatIdx] = el;
        }}
        type="button"
        role="option"
        aria-selected={isSelected}
        onMouseEnter={() => setHighlightedIdx(flatIdx)}
        onClick={(e) => {
          e.stopPropagation();
          handleChoose(item);
        }}
        className={`w-full min-h-[44px] sm:min-h-0 flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors min-w-0 ${
          isSelected
            ? 'bg-white/16 text-white ring-1 ring-white/25'
            : isHighlighted
              ? 'bg-white/10 text-white'
              : 'text-zinc-200 hover:bg-white/10 hover:text-white'
        }`}
      >
        {renderThumbnail(item, 'w-8 h-8')}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium truncate">{item.title}</p>
          <p className="text-[10px] text-zinc-400 truncate tabular-nums">
            {item.kind === 'spotify'
              ? item.subtitle || 'Spotify'
              : 'VYBE'}{' '}
            · {t('common.songsCount', { count: item.trackCount })}
          </p>
        </div>
        {isSelected && (
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        )}
      </button>
    );
  };

  optionRefs.current = [];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={t('queue.selectPlaylist')}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={handleKeyDown}
        className="w-full min-h-[44px] sm:min-h-0 min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-2xl vybe-glass-subtle hover:bg-white/12 border border-white/12 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      >
        {selectedItem ? (
          renderThumbnail(selectedItem, 'w-7 h-7')
        ) : (
          <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <ListMusic className="w-3.5 h-3.5 text-zinc-300" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-white truncate">
            {selectedItem?.title || selected?.title || t('queue.selectPlaylist')}
          </p>
          {selectedItem && (
            <p className="text-[10px] text-zinc-400 truncate tabular-nums">
              {selectedItem.kind === 'spotify' ? 'Spotify' : 'VYBE'} ·{' '}
              {t('common.songsCount', { count: selectedItem.trackCount })}
            </p>
          )}
        </div>

        <ChevronDown
          className={`w-4 h-4 text-zinc-300 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${coords.width}px`,
              maxHeight: `${Math.min(coords.maxHeight, 360)}px`,
            }}
            className="flex flex-col rounded-2xl vybe-glass-strong border border-white/16 p-2 z-[155] shadow-2xl overflow-hidden"
          >
            {/* Filter Search Input */}
            <div className="relative shrink-0 mb-1.5">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('queue.searchPlaylistsPlaceholder')}
                aria-label={t('queue.searchPlaylistsPlaceholder')}
                className="w-full pl-8 pr-7 py-2 sm:py-1.5 rounded-xl bg-white/[0.08] border border-white/12 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-white/35"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus({ preventScroll: true });
                  }}
                  aria-label={t('common.close')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Grouped Scrollable Playlist Listbox */}
            <div
              id={listboxId}
              role="listbox"
              aria-label={t('queue.selectPlaylist')}
              className="flex-1 min-h-0 overflow-y-auto vybe-scroll space-y-2 pr-0.5"
            >
              {flattenedFiltered.length === 0 ? (
                <p className="px-2.5 py-4 text-center text-[11px] text-zinc-400">
                  {t('queue.noMatchingPlaylists', { query: query.trim() })}
                </p>
              ) : (
                <>
                  {filteredPersonal.length > 0 && (
                    <div className="space-y-0.5">
                      <div className="px-2 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300/80">
                        <User className="w-3 h-3 text-amber-300/90 shrink-0" />
                        <span className="truncate">
                          {t('queue.personalPlaylistsGroup')}
                        </span>
                      </div>
                      {filteredPersonal.map((item, idx) =>
                        renderOption(item, idx)
                      )}
                    </div>
                  )}

                  {filteredSpotify.length > 0 && (
                    <div
                      className={`space-y-0.5 ${
                        filteredPersonal.length > 0
                          ? 'pt-1.5 border-t border-white/10'
                          : ''
                      }`}
                    >
                      <div className="px-2 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/90">
                        <Disc3 className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {t('queue.spotifyPlaylistsGroup')}
                        </span>
                      </div>
                      {filteredSpotify.map((item, idx) =>
                        renderOption(item, filteredPersonal.length + idx)
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
