import { Check, ChevronDown, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  computeGlassSelectLayout,
  stepOptionHighlightIndex,
  type PopoverLayoutResult,
} from '../../utils/glassSelectPosition';

export interface RankingsSelectOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface RankingsGlassSelectProps {
  value: string;
  options: RankingsSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  icon?: ReactNode;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptySearchLabel?: string;
  clearSearchLabel?: string;
  closeLabel?: string;
  reducedMotion?: boolean;
  triggerClassName?: string;
  minMenuWidth?: number;
  testId?: string;
}

export function RankingsGlassSelect({
  value,
  options,
  onChange,
  ariaLabel,
  icon,
  placeholder,
  searchable = false,
  searchPlaceholder = 'Filter...',
  emptySearchLabel = 'No matching options',
  clearSearchLabel = 'Clear',
  closeLabel = 'Close',
  reducedMotion = false,
  triggerClassName = '',
  minMenuWidth = 248,
  testId,
}: RankingsGlassSelectProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [layout, setLayout] = useState<PopoverLayoutResult | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q))
    );
  }, [options, searchQuery, searchable]);

  const recomputePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const next = computeGlassSelectLayout({
      triggerRect: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      },
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      preferredMinWidth: minMenuWidth,
      preferredMaxHeight: 332,
    });
    setLayout(next);
  }, [minMenuWidth]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const openMenu = useCallback(
    (initialMode: 'selected' | 'first' | 'last' = 'selected') => {
      recomputePosition();
      const idx =
        initialMode === 'first'
          ? 0
          : initialMode === 'last'
            ? Math.max(0, options.length - 1)
            : Math.max(
                0,
                options.findIndex((o) => o.value === value)
              );
      setHighlightedIndex(options.length > 0 ? idx : -1);
      setSearchQuery('');
      setOpen(true);
    },
    [options, recomputePosition, value]
  );

  const commitOption = useCallback(
    (nextValue: string) => {
      if (nextValue !== value) {
        onChange(nextValue);
      }
      closeMenu(true);
    },
    [closeMenu, onChange, value]
  );

  // Sync highlighted index when search narrows options
  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setHighlightedIndex(-1);
      return;
    }
    const selIdx = filteredOptions.findIndex((o) => o.value === value);
    setHighlightedIndex(selIdx >= 0 ? selIdx : 0);
  }, [filteredOptions, open, value]);

  // Focus search input on desktop popover open & scroll highlighted row into view
  useEffect(() => {
    if (!open) return;
    if (searchable && layout?.mode === 'popover') {
      const id = window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [open, searchable, layout?.mode]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const container = listContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`
    );
    target?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIndex]);

  // Outside click, Escape, resize, scroll lock (mobile sheet) & reposition listeners
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      closeMenu(false);
    };

    const handleGlobalKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closeMenu(true);
      }
    };

    const handleResizeOrScroll = (ev: Event) => {
      if (ev.type === 'scroll') {
        const target = ev.target as Node | null;
        if (target && menuRef.current?.contains(target)) {
          return;
        }
      }
      recomputePosition();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleGlobalKey, true);
    window.addEventListener('resize', handleResizeOrScroll, { passive: true });
    window.addEventListener('scroll', handleResizeOrScroll, {
      passive: true,
      capture: true,
    });

    // Prevent background page scroll on mobile bottom sheet
    const prevBodyOverflow = document.body.style.overflow;
    if (layout?.mode === 'bottom-sheet') {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleGlobalKey, true);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
      if (layout?.mode === 'bottom-sheet') {
        document.body.style.overflow = prevBodyOverflow;
      }
    };
  }, [open, closeMenu, recomputePosition, layout?.mode]);

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        stepOptionHighlightIndex(prev, 'next', filteredOptions.length)
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        stepOptionHighlightIndex(prev, 'prev', filteredOptions.length)
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(
        stepOptionHighlightIndex(-1, 'first', filteredOptions.length)
      );
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(
        stepOptionHighlightIndex(-1, 'last', filteredOptions.length)
      );
    } else if (e.key === 'Enter' || (e.key === ' ' && document.activeElement !== searchInputRef.current)) {
      e.preventDefault();
      const targetOpt = filteredOptions[highlightedIndex];
      if (targetOpt) {
        commitOption(targetOpt.value);
      }
    } else if (e.key === 'Tab') {
      closeMenu(false);
    }
  };

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        openMenu('first');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        openMenu('last');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu('selected');
      }
      return;
    }
    handleMenuKeyDown(e);
  };

  const activeOptionId =
    open && highlightedIndex >= 0 && filteredOptions[highlightedIndex]
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  const displayLabel = selectedOption?.label ?? placeholder ?? '';

  const menuListContent = (
    <>
      {searchable && (
        <div className="p-2 pb-1.5 border-b border-violet-300/12 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-violet-300/70 absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleMenuKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full min-h-[36px] pl-8.5 pr-8 py-1.5 rounded-xl bg-white/[0.06] border border-violet-300/15 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-violet-400/50 focus:bg-white/[0.09] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={clearSearchLabel}
                className="absolute right-1.5 p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div
        ref={listContainerRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        aria-activedescendant={activeOptionId}
        tabIndex={searchable ? -1 : 0}
        onKeyDown={handleMenuKeyDown}
        className="overflow-y-auto overscroll-contain vybe-scroll p-1.5 space-y-0.5 focus:outline-none"
        style={{
          maxHeight: layout
            ? Math.max(140, layout.maxHeight - (searchable ? 54 : 0) - (layout.mode === 'bottom-sheet' ? 56 : 0))
            : 280,
        }}
      >
        {filteredOptions.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-zinc-400">
            {emptySearchLabel}
          </div>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt.value}
                id={`${listboxId}-opt-${idx}`}
                data-option-index={idx}
                data-selected={isSelected ? 'true' : 'false'}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => commitOption(opt.value)}
                className={`w-full min-h-[40px] sm:min-h-[38px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 text-xs sm:text-[13px] transition-[background-color,border-color,color] duration-150 ${
                  isSelected
                    ? 'bg-violet-500/24 text-violet-50 font-semibold border border-violet-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : isHighlighted
                      ? 'bg-violet-400/14 text-white border border-transparent'
                      : 'text-zinc-200/90 hover:bg-violet-400/12 hover:text-white border border-transparent'
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                {isSelected && (
                  <Check
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-violet-300 shrink-0"
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  const portalMenu =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && layout && (
              layout.mode === 'bottom-sheet' ? (
                <div
                  key="glass-select-sheet-backdrop"
                  data-portal-menu="true"
                  className="fixed inset-0 z-[240] flex items-end justify-center"
                >
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
                    onClick={() => closeMenu(true)}
                    className="absolute inset-0 bg-black/62 backdrop-blur-[3px]"
                  />

                  <motion.div
                    ref={menuRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label={ariaLabel}
                    data-testid={testId ? `${testId}-menu` : undefined}
                    data-portal-menu="true"
                    initial={reducedMotion ? false : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.21,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="relative w-full max-w-lg rounded-t-[20px] vybe-glass-violet-menu border-t border-x border-violet-300/22 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] overflow-hidden flex flex-col"
                    style={{ maxHeight: layout.maxHeight }}
                  >
                    <div className="shrink-0 pt-2.5 pb-2 px-4 border-b border-violet-300/12 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-200 truncate">
                        {ariaLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => closeMenu(true)}
                        aria-label={closeLabel}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {menuListContent}
                  </motion.div>
                </div>
              ) : (
                <motion.div
                  key="glass-select-popover"
                  ref={menuRef}
                  data-testid={testId ? `${testId}-menu` : undefined}
                  data-portal-menu="true"
                  data-placement={layout.placement}
                  initial={
                    reducedMotion
                      ? false
                      : {
                          opacity: 0,
                          y: layout.placement === 'top' ? 6 : -6,
                          scale: 0.975,
                        }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    reducedMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          y: layout.placement === 'top' ? 4 : -4,
                          scale: 0.98,
                        }
                  }
                  transition={{
                    duration: reducedMotion ? 0 : 0.19,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  style={{
                    position: 'fixed',
                    left: layout.left,
                    width: layout.width,
                    ...(layout.placement === 'top'
                      ? {
                          bottom:
                            typeof window !== 'undefined'
                              ? window.innerHeight - layout.top
                              : 0,
                        }
                      : { top: layout.top }),
                    transformOrigin:
                      layout.placement === 'top' ? 'bottom center' : 'top center',
                  }}
                  className="z-[240] rounded-[16px] vybe-glass-violet-menu overflow-hidden flex flex-col"
                >
                  {menuListContent}
                </motion.div>
              )
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu('selected');
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`group w-full min-h-[42px] px-3.5 py-2 rounded-[15px] flex items-center justify-between gap-2.5 text-left text-xs sm:text-sm transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/75 ${
          open
            ? 'bg-[#1a1430]/92 border border-violet-400/50 text-white shadow-[0_0_24px_-6px_rgba(139,92,246,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]'
            : 'bg-[#120f20]/75 hover:bg-[#19142c]/88 border border-violet-300/18 hover:border-violet-300/35 text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
        } backdrop-blur-xl ${triggerClassName}`}
      >
        <span className="flex items-center gap-2.5 min-w-0 flex-1">
          {icon && (
            <span
              aria-hidden="true"
              className={`shrink-0 transition-colors duration-150 ${
                open
                  ? 'text-violet-300'
                  : 'text-zinc-400 group-hover:text-violet-200'
              }`}
            >
              {icon}
            </span>
          )}
          <span className="truncate font-medium">{displayLabel}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open
              ? 'rotate-180 text-violet-300'
              : 'text-zinc-400 group-hover:text-zinc-200'
          }`}
        />
      </button>

      {portalMenu}
    </div>
  );
}
