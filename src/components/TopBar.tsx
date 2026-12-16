import {
  Award,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Compass,
  Disc3,
  EyeOff,
  Heart,
  Home,
  LayoutGrid,
  Library,
  ListMusic,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Move,
  Music2,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  buildStageTransitionKey,
  computeNextNavbarScrolled,
  isPrimaryStageScrollElement,
  measurePrimaryStageScrollTop,
  readWindowScrollTop,
  TOPBAR_SCROLL_ENTER_PX,
} from '../utils/scrollNavbarLogic';
import { PWAInstallTrigger } from './PWAInstallControl';
import { UserAvatar } from './UserAvatar';
import { VybeLogo } from './VybeLogo';
import { VyboLauncherButton } from './vybo/VyboLauncherButton';

export function TopBar() {
  const {
    activeView,
    homeSurfaceMode,
    setHomeSurfaceMode,
    libraryTab,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    selectedPodcastId,
    navigateTo,
    settings,
    updateSettings,
    setVisualMode,
    effectiveLayoutPreset,
    activeClockConfig,
    isEditingLayout,
    setIsEditingLayout,
    cancelPreviewLayoutPreset,
    isImmersivePlayerView,
    isFullscreenActive,
    toggleImmersiveFullscreen,
    hideControlsManually,
    user,
    spotifyStatus,
    setAccountModalOpen,
    setMenuInteracting,
    logout,
  } = useVybe();
  const { t, language } = useTranslation();

  const isUltraMinimal = effectiveLayoutPreset === 'ultra-minimal';
  const isVideoBgNormal = false;

  const canEditHomeLayout =
    activeView === 'home' &&
    homeSurfaceMode === 'stage' &&
    settings.visualMode === 'normal';

  const expectedStageKey = buildStageTransitionKey({
    visualMode: settings.visualMode,
    activeView,
    homeSurfaceMode,
  });

  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    let rafId: number | null = null;
    let pendingScrollEl: HTMLElement | null = null;

    const syncNow = () => {
      pendingScrollEl = null;
      const top = Math.max(
        readWindowScrollTop(),
        measurePrimaryStageScrollTop(expectedStageKey)
      );
      const next = top >= TOPBAR_SCROLL_ENTER_PX;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };

    // Re-evaluate immediately and right after route/view transition frame
    syncNow();
    const mountRaf = window.requestAnimationFrame(syncNow);

    const flushScroll = () => {
      rafId = null;
      let y = readWindowScrollTop();
      if (
        pendingScrollEl &&
        pendingScrollEl.isConnected &&
        isPrimaryStageScrollElement(pendingScrollEl, expectedStageKey)
      ) {
        y = Math.max(y, pendingScrollEl.scrollTop);
      } else {
        pendingScrollEl = null;
        y = Math.max(y, measurePrimaryStageScrollTop(expectedStageKey));
      }
      setIsScrolled((prev) => computeNextNavbarScrolled(prev, y));
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (
        target === window ||
        target === document ||
        target === document.documentElement ||
        target === document.body
      ) {
        pendingScrollEl = null;
      } else if (target instanceof HTMLElement) {
        if (isPrimaryStageScrollElement(target, expectedStageKey)) {
          pendingScrollEl = target;
        } else if (target === pendingScrollEl) {
          // Tracked container shrank back to non-scrollable state (scrollTop clamped to 0)
          pendingScrollEl = null;
        } else {
          return;
        }
      } else {
        return;
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushScroll);
      }
    };

    document.addEventListener('scroll', handleScroll, {
      passive: true,
      capture: true,
    });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', syncNow, { passive: true });

    return () => {
      window.cancelAnimationFrame(mountRaf);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', syncNow);
    };
  }, [
    expectedStageKey,
    libraryTab,
    selectedAlbumId,
    selectedArtistId,
    selectedPlaylistId,
    selectedPodcastId,
  ]);

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isVideoBgNormal || !activeClockConfig.visible) return;
    setNow(new Date());
    const id = window.setInterval(
      () => setNow(new Date()),
      activeClockConfig.showSeconds ? 1000 : 5000
    );
    return () => window.clearInterval(id);
  }, [
    isVideoBgNormal,
    activeClockConfig.visible,
    activeClockConfig.showSeconds,
  ]);

  const hours24 = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const seconds = now.getSeconds().toString().padStart(2, '0');
  const displayHour =
    activeClockConfig.format === '24h'
      ? hours24.toString().padStart(2, '0')
      : String(hours24 % 12 || 12);
  const compactTime = activeClockConfig.showSeconds
    ? `${displayHour}:${minutes}:${seconds}`
    : `${displayHour}:${minutes}`;

  const handleReturnHomeStage = () => {
    if (isEditingLayout) setIsEditingLayout(false);
    cancelPreviewLayoutPreset();
    setHomeSurfaceMode('stage');
    navigateTo('home');
  };

  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileHamburgerBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileDrawerOpenRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMenuInteracting(profileOpen || mobileMenuOpen);
    return () => setMenuInteracting(false);
  }, [profileOpen, mobileMenuOpen, setMenuInteracting]);

  useEffect(() => {
    if (!profileOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) {
      if (wasMobileDrawerOpenRef.current) {
        wasMobileDrawerOpenRef.current = false;
        mobileHamburgerBtnRef.current?.focus();
      }
      return;
    }

    wasMobileDrawerOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const raf = window.requestAnimationFrame(() => {
      drawerCloseBtnRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !drawerRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !drawerRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const ghostBtnClass = isUltraMinimal
    ? 'bg-transparent border border-transparent hover:bg-white/[0.08] text-white/75 hover:text-white'
    : 'text-zinc-200 vybe-glass-subtle hover:bg-white/15';

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const primaryNavItems = [
    {
      id: 'stage',
      label: t('nav.stage'),
      icon: Disc3,
      active:
        activeView === 'home' &&
        homeSurfaceMode === 'stage' &&
        settings.visualMode === 'normal',
      onClick: () => {
        cancelPreviewLayoutPreset();
        setHomeSurfaceMode('stage');
        navigateTo('home');
        closeMobileMenu();
      },
    },
    {
      id: 'forYou',
      label: t('nav.forYou'),
      icon: Home,
      active: activeView === 'home' && homeSurfaceMode === 'feed',
      onClick: () => {
        if (isEditingLayout) setIsEditingLayout(false);
        cancelPreviewLayoutPreset();
        setHomeSurfaceMode('feed');
        navigateTo('home');
        closeMobileMenu();
      },
    },
    {
      id: 'discover',
      label: t('nav.discover'),
      icon: Compass,
      active: activeView === 'discover',
      onClick: () => {
        if (isEditingLayout) setIsEditingLayout(false);
        cancelPreviewLayoutPreset();
        navigateTo('discover');
        closeMobileMenu();
      },
    },
    {
      id: 'search',
      label: t('nav.search'),
      icon: Search,
      active: activeView === 'search',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('search');
        closeMobileMenu();
      },
    },
    {
      id: 'library',
      label: t('nav.library'),
      icon: Library,
      active: activeView === 'library' && libraryTab !== 'favorites',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('library');
        closeMobileMenu();
      },
    },
    {
      id: 'podcasts',
      label: t('nav.podcasts'),
      icon: Radio,
      active: activeView === 'podcasts' || activeView === 'podcast',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('podcasts');
        closeMobileMenu();
      },
    },
    {
      id: 'rankings',
      label: t('nav.rankings'),
      icon: Award,
      active: activeView === 'rankings',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('rankings');
        closeMobileMenu();
      },
    },
    {
      id: 'playlists',
      label: t('nav.playlists'),
      icon: ListMusic,
      active:
        (activeView === 'library' && libraryTab === 'playlists') ||
        activeView === 'playlist',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('library', { libraryTab: 'playlists' });
        closeMobileMenu();
      },
    },
    {
      id: 'favorites',
      label: t('nav.favorites'),
      icon: Heart,
      active: activeView === 'library' && libraryTab === 'favorites',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('library', { libraryTab: 'favorites' });
        closeMobileMenu();
      },
    },
  ];

  const mobileDrawer =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {mobileMenuOpen && (
              <div
                className="fixed inset-0 z-[160] min-[800px]:hidden"
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.primaryNav')}
                data-testid="mobile-nav-drawer"
              >
                {/* Translucent backdrop dim preserving subtle animated background visibility */}
                <motion.div
                  initial={settings.reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={settings.reducedMotion ? undefined : { opacity: 0 }}
                  transition={{
                    duration: settings.reducedMotion ? 0 : 0.26,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={closeMobileMenu}
                  className="absolute inset-0 bg-black/42"
                />

                {/* Floating Liquid Glass Sheet */}
                <motion.aside
                  ref={drawerRef}
                  initial={
                    settings.reducedMotion
                      ? false
                      : { x: -28, opacity: 0, scale: 0.97 }
                  }
                  animate={{ x: 0, opacity: 1, scale: 1 }}
                  exit={
                    settings.reducedMotion
                      ? { opacity: 0 }
                      : { x: -24, opacity: 0, scale: 0.98 }
                  }
                  transition={
                    settings.reducedMotion
                      ? { duration: 0 }
                      : { duration: 0.32, ease: [0.22, 1, 0.36, 1] }
                  }
                  onTouchStart={(e) => {
                    const t0 = e.touches[0];
                    if (t0) touchStartRef.current = { x: t0.clientX, y: t0.clientY };
                  }}
                  onTouchEnd={(e) => {
                    const start = touchStartRef.current;
                    touchStartRef.current = null;
                    const t1 = e.changedTouches[0];
                    if (!start || !t1) return;
                    const dx = t1.clientX - start.x;
                    const dy = Math.abs(t1.clientY - start.y);
                    if (dx < -55 && dy < 70) {
                      closeMobileMenu();
                    }
                  }}
                  style={{ willChange: 'transform, opacity' }}
                  className="fixed top-[max(12px,env(safe-area-inset-top,0px))] bottom-[max(12px,env(safe-area-inset-bottom,0px))] left-[max(10px,env(safe-area-inset-left,0px))] w-[min(324px,calc(100vw-24px))] rounded-[28px] vybe-liquid-glass-drawer flex flex-col overflow-hidden"
                >
                  {/* Subtle Top Glass Specular Rim */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/[0.11] via-white/[0.025] to-transparent z-0"
                  />

                  {/* Restrained One-Shot Glass Reflection Sweep on Open */}
                  {!settings.reducedMotion && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent vybe-glass-sheen-once z-20"
                    />
                  )}

                  {/* Minimal Floating Header */}
                  <div className="relative z-10 px-4 pt-3.5 pb-3 border-b border-white/[0.1] flex items-center justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        handleReturnHomeStage();
                        closeMobileMenu();
                      }}
                      aria-label={t('nav.returnHome')}
                      className="px-1 min-h-[44px] flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 active:scale-[0.98] transition-transform"
                    >
                      <VybeLogo size="sm" withWordmark />
                    </button>
                    <button
                      ref={drawerCloseBtnRef}
                      type="button"
                      onClick={closeMobileMenu}
                      aria-label={t('nav.closeMenu')}
                      data-testid="mobile-drawer-close-btn"
                      className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 border border-white/[0.12] text-white/75 hover:text-white transition-all"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Scrollable Drawer Body */}
                  <div className="relative z-10 flex-1 min-h-0 overflow-y-auto vybe-scroll px-3.5 py-3.5 space-y-4">
                    {/* Compact Floating Glass Profile Area */}
                    {user && (
                      <motion.button
                        type="button"
                        initial={
                          settings.reducedMotion ? false : { opacity: 0, y: -6 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: settings.reducedMotion ? 0 : 0.26,
                          delay: settings.reducedMotion ? 0 : 0.04,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        onClick={() => {
                          wasMobileDrawerOpenRef.current = false;
                          closeMobileMenu();
                          setAccountModalOpen(true);
                        }}
                        className="w-full min-h-[56px] rounded-2xl vybe-liquid-glass-card hover:bg-white/[0.1] active:scale-[0.985] px-3 py-2.5 flex items-center gap-3 text-left transition-all"
                      >
                        <UserAvatar
                          user={user}
                          sizeClass="w-10 h-10"
                          roundedClass="rounded-full"
                          textClass="text-sm"
                          className="ring-1 ring-white/25 shadow-sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-white truncate leading-tight">
                            {user.displayName}
                          </p>
                          <p className="text-[11px] text-white/65 truncate flex items-center gap-1.5 mt-0.5">
                            <Music2
                              className={`w-3 h-3 shrink-0 ${
                                spotifyStatus?.authenticated
                                  ? 'text-emerald-400'
                                  : 'text-white/45'
                              }`}
                            />
                            <span className="truncate">
                              {spotifyStatus?.authenticated
                                ? spotifyStatus.displayName || t('account.menuSpotifyConnected')
                                : t('account.menuSpotifyDisconnected')}
                            </span>
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-white/45 shrink-0" />
                      </motion.button>
                    )}

                    {/* Primary Destinations */}
                    <nav className="space-y-0.5" aria-label={t('nav.primaryNav')}>
                      {primaryNavItems.map((item, idx) => {
                        const Icon = item.icon;
                        return (
                          <motion.button
                            key={item.id}
                            type="button"
                            initial={
                              settings.reducedMotion ? false : { opacity: 0, x: -10 }
                            }
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: settings.reducedMotion ? 0 : 0.24,
                              delay: settings.reducedMotion ? 0 : 0.07 + idx * 0.026,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            onClick={item.onClick}
                            className={`relative w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap active:scale-[0.985] ${
                              item.active
                                ? 'text-white font-semibold'
                                : 'text-white/72 font-medium hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            {item.active && (
                              <motion.span
                                layoutId="mobile-nav-active-glass"
                                transition={
                                  settings.reducedMotion
                                    ? { duration: 0 }
                                    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
                                }
                                aria-hidden="true"
                                className="absolute inset-0 rounded-2xl bg-white/[0.11] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] pointer-events-none"
                              />
                            )}
                            <span className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                              <Icon
                                className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                                  item.active ? 'text-white' : 'text-white/60'
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.active && (
                              <span
                                aria-hidden="true"
                                className="relative z-10 w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] shrink-0"
                              />
                            )}
                          </motion.button>
                        );
                      })}
                    </nav>

                    {/* Secondary Options */}
                    <motion.div
                      initial={
                        settings.reducedMotion ? false : { opacity: 0, y: 6 }
                      }
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: settings.reducedMotion ? 0 : 0.26,
                        delay: settings.reducedMotion ? 0 : 0.22,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="pt-3.5 border-t border-white/[0.1] space-y-0.5"
                    >
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
                        {t('nav.customizationSection')}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingLayout) setIsEditingLayout(false);
                          cancelPreviewLayoutPreset();
                          setVisualMode('cinema');
                          closeMobileMenu();
                        }}
                        className={`relative w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap active:scale-[0.985] ${
                          settings.visualMode === 'cinema'
                            ? 'text-white font-semibold bg-white/[0.11] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'border border-transparent text-white/72 font-medium hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Clapperboard
                          className={`w-[18px] h-[18px] shrink-0 ${
                            settings.visualMode === 'cinema'
                              ? 'text-white'
                              : 'text-white/60'
                          }`}
                        />
                        <span className="truncate flex-1 text-left">
                          {t('nav.cinema')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingLayout) setIsEditingLayout(false);
                          cancelPreviewLayoutPreset();
                          if (settings.visualMode !== 'normal') {
                            setVisualMode('normal');
                          }
                          navigateTo('replay');
                          closeMobileMenu();
                        }}
                        className={`relative w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap active:scale-[0.985] ${
                          activeView === 'replay'
                            ? 'text-white font-semibold bg-white/[0.11] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'border border-transparent text-white/72 font-medium hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <BarChart3
                          className={`w-[18px] h-[18px] shrink-0 ${
                            activeView === 'replay'
                              ? 'text-white'
                              : 'text-white/60'
                          }`}
                        />
                        <span className="truncate flex-1 text-left">
                          {t('nav.replay')}
                        </span>
                        {activeView === 'replay' && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] shrink-0"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingLayout) setIsEditingLayout(false);
                          cancelPreviewLayoutPreset();
                          if (settings.visualMode !== 'normal') {
                            setVisualMode('normal');
                          }
                          navigateTo('rooms');
                          closeMobileMenu();
                        }}
                        className={`relative w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap active:scale-[0.985] ${
                          activeView === 'rooms'
                            ? 'text-white font-semibold bg-white/[0.11] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'border border-transparent text-white/72 font-medium hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Radio
                          className={`w-[18px] h-[18px] shrink-0 ${
                            activeView === 'rooms'
                              ? 'text-white'
                              : 'text-white/60'
                          }`}
                        />
                        <span className="truncate flex-1 text-left">
                          {t('nav.rooms')}
                        </span>
                        {activeView === 'rooms' && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] shrink-0"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingLayout) setIsEditingLayout(false);
                          cancelPreviewLayoutPreset();
                          navigateTo('settings');
                          closeMobileMenu();
                        }}
                        className={`relative w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap active:scale-[0.985] ${
                          activeView === 'settings'
                            ? 'text-white font-semibold bg-white/[0.11] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'border border-transparent text-white/72 font-medium hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Settings
                          className={`w-[18px] h-[18px] shrink-0 ${
                            activeView === 'settings' ? 'text-white' : 'text-white/60'
                          }`}
                        />
                        <span className="truncate flex-1 text-left">
                          {t('nav.appearance')}
                        </span>
                        {activeView === 'settings' && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] shrink-0"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          cancelPreviewLayoutPreset();
                          setHomeSurfaceMode('stage');
                          setVisualMode('normal');
                          navigateTo('home');
                          setIsEditingLayout(true);
                          closeMobileMenu();
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-medium text-white/72 hover:bg-white/[0.06] hover:text-white active:scale-[0.985] transition-all whitespace-nowrap"
                      >
                        <LayoutGrid className="w-[18px] h-[18px] shrink-0 text-white/60" />
                        <span className="truncate">{t('nav.editLayout')}</span>
                      </button>

                      {isImmersivePlayerView && !isEditingLayout && (
                        <button
                          type="button"
                          onClick={() => {
                            closeMobileMenu();
                            hideControlsManually();
                          }}
                          className="w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-medium text-white/72 hover:bg-white/[0.06] hover:text-white active:scale-[0.985] transition-all whitespace-nowrap"
                        >
                          <EyeOff className="w-[18px] h-[18px] shrink-0 text-white/60" />
                          <span className="truncate">{t('nav.hideUi')}</span>
                        </button>
                      )}

                      <div className="pt-1">
                        <PWAInstallTrigger variant="drawer" onAction={closeMobileMenu} />
                      </div>
                    </motion.div>
                  </div>

                  {/* Drawer Footer: Neutral Glass Language Switcher & Log Out */}
                  <div className="relative z-10 px-4 py-3 border-t border-white/[0.1] bg-black/20 space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-xs text-white/60 font-medium">
                        {t('nav.languageLabel')}
                      </span>
                      <div
                        role="group"
                        aria-label={t('nav.languageLabel')}
                        className="inline-flex rounded-full bg-white/[0.06] p-0.5 border border-white/[0.12]"
                      >
                        <button
                          type="button"
                          onClick={() => updateSettings({ language: 'es' })}
                          aria-pressed={language === 'es'}
                          className={`min-h-[32px] px-3 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                            language === 'es'
                              ? 'bg-white/[0.16] text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'text-white/60 hover:text-white border border-transparent'
                          }`}
                        >
                          Español
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSettings({ language: 'en' })}
                          aria-pressed={language === 'en'}
                          className={`min-h-[32px] px-3 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                            language === 'en'
                              ? 'bg-white/[0.16] text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'text-white/60 hover:text-white border border-transparent'
                          }`}
                        >
                          English
                        </button>
                      </div>
                    </div>

                    {user && (
                      <button
                        type="button"
                        onClick={() => {
                          wasMobileDrawerOpenRef.current = false;
                          closeMobileMenu();
                          void logout();
                        }}
                        className="w-full min-h-[44px] px-3 rounded-2xl flex items-center gap-3 text-xs font-medium text-white/70 hover:text-rose-200 hover:bg-rose-500/12 active:scale-[0.985] transition-all whitespace-nowrap"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>{t('auth.logOut')}</span>
                      </button>
                    )}
                  </div>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  const topbarSurfaceClass = isScrolled ? 'vybe-topbar--scrolled' : '';

  return (
    <>
      <header
        data-testid="vybe-topbar-header"
        data-scrolled={isScrolled ? 'true' : 'false'}
        className={`vybe-topbar ${topbarSurfaceClass} w-full pl-[max(10px,env(safe-area-inset-left,0px))] pr-[max(10px,env(safe-area-inset-right,0px))] sm:pl-[max(20px,env(safe-area-inset-left,0px))] sm:pr-[max(20px,env(safe-area-inset-right,0px))] lg:pl-[max(28px,env(safe-area-inset-left,0px))] lg:pr-[max(28px,env(safe-area-inset-right,0px))] pt-[max(10px,env(safe-area-inset-top,0px))] sm:pt-[max(14px,env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between gap-1 sm:gap-4 z-30`}
        style={
          isUltraMinimal && !isScrolled
            ? { textShadow: '0 2px 10px rgba(0, 0, 0, 0.8)' }
            : !isScrolled
              ? { textShadow: '0 1px 10px rgba(0, 0, 0, 0.42)' }
              : undefined
        }
      >
        {/* Left: Mobile / Narrow Hamburger + Wordmark + Desktop Primary Navigation */}
        <div className="flex items-center gap-1 sm:gap-3.5 lg:gap-6 min-w-0">
          <button
            ref={mobileHamburgerBtnRef}
            type="button"
            data-testid="mobile-hamburger-btn"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={t('nav.openMenu')}
            aria-expanded={mobileMenuOpen}
            className="min-[800px]:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-xl flex items-center justify-center text-zinc-100 hover:bg-white/12 active:scale-95 transition-all shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleReturnHomeStage}
            aria-label={t('nav.returnHome')}
            title={t('nav.returnHome')}
            className={`hover:opacity-100 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md px-1 min-h-[44px] sm:min-h-0 flex items-center cursor-pointer ${
              isUltraMinimal ? 'opacity-80' : 'opacity-95'
            }`}
          >
            <VybeLogo size="xs" withWordmark imgClassName="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          <nav
            aria-label={t('nav.primaryNav')}
            className={`hidden min-[800px]:flex items-center gap-2.5 min-[960px]:gap-3.5 min-[1100px]:gap-5 text-xs min-[1100px]:text-sm font-medium transition-opacity duration-300 ${
              isUltraMinimal ? 'opacity-70 hover:opacity-100 focus-within:opacity-100' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                setHomeSurfaceMode('stage');
                navigateTo('home');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'home' && homeSurfaceMode === 'stage'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.stage')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (isEditingLayout) setIsEditingLayout(false);
                cancelPreviewLayoutPreset();
                setHomeSurfaceMode('feed');
                navigateTo('home');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'home' && homeSurfaceMode === 'feed'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.forYou')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (isEditingLayout) setIsEditingLayout(false);
                cancelPreviewLayoutPreset();
                navigateTo('discover');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'discover'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.discover')}
            </button>
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('search');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'search'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.search')}
            </button>
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('library');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'library' || activeView === 'playlist'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.library')}
            </button>
            <button
              type="button"
              data-testid="desktop-nav-podcasts"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('podcasts');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'podcasts' || activeView === 'podcast'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.podcasts')}
            </button>
            <button
              type="button"
              data-testid="desktop-nav-rankings"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('rankings');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
                activeView === 'rankings'
                  ? 'text-white border-white/75'
                  : 'text-zinc-300/75 border-transparent hover:text-white'
              }`}
            >
              {t('nav.rankings')}
            </button>

            {user && !isEditingLayout && (
              <VyboLauncherButton
                variant="desktop-nav"
                isUltraMinimal={isUltraMinimal}
              />
            )}
          </nav>
        </div>

        {/* Right: Quick Mobile Actions + Desktop Controls + Profile Menu */}
        <div
          className={`flex items-center gap-1.5 sm:gap-2.5 shrink-0 transition-opacity duration-300 ${
            isUltraMinimal ? 'opacity-75 hover:opacity-100 focus-within:opacity-100' : ''
          }`}
        >
          {isVideoBgNormal && activeClockConfig.visible && (
            <time
              aria-label={
                language === 'es'
                  ? `Hora actual ${compactTime}`
                  : `Current time ${compactTime}`
              }
              className="hidden sm:inline-block font-clock text-xl font-light tracking-wider text-zinc-100 tabular-nums px-2 select-none"
              style={{
                opacity: Math.max(0.35, activeClockConfig.opacity / 100),
                textShadow: '0 0 18px rgba(var(--vybe-glow), 0.45)',
              }}
            >
              {compactTime}
            </time>
          )}

          {/* Mobile VYBO Companion Launcher & Quick Search Trigger */}
          {user && !isEditingLayout && (
            <VyboLauncherButton
              variant="mobile-header"
              isUltraMinimal={isUltraMinimal}
            />
          )}

          {!isEditingLayout && (
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('search');
              }}
              aria-label={t('nav.search')}
              className={`min-[800px]:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                activeView === 'search'
                  ? 'bg-white/20 text-white'
                  : isUltraMinimal
                    ? 'bg-transparent text-white/80 hover:bg-white/[0.08]'
                    : 'vybe-glass-subtle text-zinc-200 hover:bg-white/15'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {canEditHomeLayout && (
            <button
              type="button"
              onClick={() => setIsEditingLayout(!isEditingLayout)}
              aria-pressed={isEditingLayout}
              title={t('layout.editorSubtitle')}
              aria-label={isEditingLayout ? t('nav.done') : t('nav.editLayout')}
              className={`${
                isEditingLayout ? 'flex' : 'hidden min-[800px]:flex'
              } items-center gap-1.5 px-3 min-[800px]:px-2.5 min-h-[44px] min-[800px]:min-h-0 min-[800px]:py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isEditingLayout
                  ? 'bg-white text-zinc-950 font-semibold shadow'
                  : ghostBtnClass
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              {!isUltraMinimal && (
                <span className={isEditingLayout ? 'inline' : 'hidden min-[1100px]:inline'}>
                  {isEditingLayout ? t('nav.done') : t('nav.editLayout')}
                </span>
              )}
            </button>
          )}

          {activeView !== 'settings' && !isEditingLayout && (
            <button
              type="button"
              onClick={hideControlsManually}
              title={t('nav.hideControls')}
              aria-label={t('nav.hideControls')}
              className={`hidden min-[800px]:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${ghostBtnClass}`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              {!isUltraMinimal && (
                <span className="hidden min-[1100px]:inline">{t('nav.hideUi')}</span>
              )}
            </button>
          )}

          {isImmersivePlayerView && !isEditingLayout && (
            <button
              type="button"
              data-testid="topbar-fullscreen-btn"
              onClick={() => void toggleImmersiveFullscreen()}
              aria-pressed={isFullscreenActive}
              title={
                isFullscreenActive
                  ? t('nav.exitFullscreen')
                  : t('nav.enterFullscreen')
              }
              aria-label={
                isFullscreenActive
                  ? t('nav.exitFullscreen')
                  : t('nav.enterFullscreen')
              }
              className={`hidden min-[800px]:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${ghostBtnClass}`}
            >
              {isFullscreenActive ? (
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isEditingLayout) setIsEditingLayout(false);
              cancelPreviewLayoutPreset();
              navigateTo(activeView === 'settings' ? 'home' : 'settings');
            }}
            aria-label={t('nav.settings')}
            title={t('nav.settings')}
            className={`hidden min-[800px]:flex p-2 rounded-xl transition-colors shrink-0 ${
              activeView === 'settings'
                ? 'bg-white/20 text-white'
                : isUltraMinimal
                  ? 'bg-transparent text-white/75 hover:text-white hover:bg-white/[0.08]'
                  : 'vybe-glass-subtle text-zinc-200/85 hover:text-white hover:bg-white/15'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {user && (
            <div ref={profileMenuRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="topbar-profile-btn"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label={user.displayName}
                title={user.displayName}
                onClick={() => setProfileOpen((o) => !o)}
                className={`flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] min-[800px]:min-w-0 min-[800px]:min-h-0 p-1.5 min-[800px]:pl-1 min-[800px]:pr-2 min-[800px]:py-1 rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  profileOpen
                    ? 'bg-white/20 text-white'
                    : isUltraMinimal
                      ? 'bg-transparent text-white/80 hover:text-white hover:bg-white/[0.08]'
                      : 'vybe-glass-subtle text-zinc-100 hover:bg-white/15'
                }`}
              >
                <UserAvatar
                  user={user}
                  sizeClass="w-7 h-7 min-[800px]:w-6 min-[800px]:h-6"
                  roundedClass="rounded-lg"
                  textClass="text-[11px]"
                  className="border border-white/20"
                />
                <span className="hidden min-[1100px]:inline max-w-[100px] truncate text-xs font-medium">
                  {user.displayName}
                </span>
                <ChevronDown className="hidden min-[800px]:inline w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-2xl vybe-glass-strong border border-white/15 shadow-2xl p-2 z-[90] space-y-1"
                >
                  <div className="px-3 py-2 border-b border-white/10">
                    <p className="text-xs font-semibold text-white truncate">
                      {user.displayName}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {user.email}
                    </p>
                    <div className="flex items-center gap-1.5 mt-1.5 text-[11px]">
                      <Music2
                        className={`w-3 h-3 shrink-0 ${
                          spotifyStatus?.authenticated
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                      />
                      <span
                        className={`truncate ${
                          spotifyStatus?.authenticated
                            ? 'text-emerald-200'
                            : 'text-zinc-400'
                        }`}
                      >
                        {spotifyStatus?.authenticated
                          ? `${t('account.menuSpotifyConnected')} · ${
                              spotifyStatus.displayName || 'Spotify'
                            }`
                          : t('account.menuSpotifyDisconnected')}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menu-account-privacy-btn"
                    onClick={() => {
                      setProfileOpen(false);
                      setAccountModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('account.menuProfile')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      if (isEditingLayout) setIsEditingLayout(false);
                      cancelPreviewLayoutPreset();
                      navigateTo('settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <Settings className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('account.menuSettings')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      if (isEditingLayout) setIsEditingLayout(false);
                      cancelPreviewLayoutPreset();
                      setVisualMode('cinema');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <Clapperboard className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('nav.cinema')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      if (isEditingLayout) setIsEditingLayout(false);
                      cancelPreviewLayoutPreset();
                      if (settings.visualMode !== 'normal') {
                        setVisualMode('normal');
                      }
                      navigateTo('replay');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('nav.replay')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      if (isEditingLayout) setIsEditingLayout(false);
                      cancelPreviewLayoutPreset();
                      if (settings.visualMode !== 'normal') {
                        setVisualMode('normal');
                      }
                      navigateTo('rooms');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <Radio className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('nav.rooms')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      cancelPreviewLayoutPreset();
                      setHomeSurfaceMode('stage');
                      navigateTo('home');
                      if (settings.visualMode === 'normal') {
                        setIsEditingLayout(true);
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap text-left"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{t('account.menuLayouts')}</span>
                  </button>

                  <PWAInstallTrigger
                    variant="menu"
                    onAction={() => setProfileOpen(false)}
                  />

                  <div className="px-2.5 py-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-400">
                      {t('nav.languageLabel')}
                    </span>
                    <div
                      role="group"
                      aria-label={t('nav.languageLabel')}
                      className="inline-flex rounded-full bg-white/[0.06] p-0.5 border border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'es' })}
                        aria-pressed={language === 'es'}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          language === 'es'
                            ? 'bg-white/[0.16] text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'text-zinc-300 hover:text-white border border-transparent'
                        }`}
                      >
                        Español
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'en' })}
                        aria-pressed={language === 'en'}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          language === 'en'
                            ? 'bg-white/[0.16] text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'text-zinc-300 hover:text-white border border-transparent'
                        }`}
                      >
                        English
                      </button>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-white/10">
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="menu-logout-btn"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-xs font-medium text-rose-200 hover:bg-rose-500/15 transition-colors whitespace-nowrap text-left"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      <span>{t('auth.logOut')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      {mobileDrawer}
    </>
  );
}

