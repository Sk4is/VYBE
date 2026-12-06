import {
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Disc3,
  EyeOff,
  Film,
  Heart,
  Home,
  LayoutGrid,
  Library,
  ListMusic,
  LogOut,
  Menu,
  Move,
  Music2,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { CanvasBackgroundMode, VisualMode } from '../types/music';
import { PWAInstallTrigger } from './PWAInstallControl';
import { UserAvatar } from './UserAvatar';
import { VybeLogo } from './VybeLogo';

export function TopBar() {
  const {
    activeView,
    homeSurfaceMode,
    setHomeSurfaceMode,
    libraryTab,
    navigateTo,
    settings,
    updateSettings,
    setVisualMode,
    setCanvasBackgroundMode,
    effectiveLayoutPreset,
    activeClockConfig,
    isEditingLayout,
    setIsEditingLayout,
    cancelPreviewLayoutPreset,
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

  const canvasBgMode: CanvasBackgroundMode =
    settings.canvasBackgroundMode === 'reactive' ? 'reactive' : 'spotify-canvas';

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
      active:
        activeView === 'library' &&
        libraryTab !== 'playlists' &&
        libraryTab !== 'favorites',
      onClick: () => {
        cancelPreviewLayoutPreset();
        navigateTo('library', { libraryTab: 'albums' });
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

  const visualModeItems: {
    id: VisualMode;
    label: string;
    desc: string;
    icon: typeof Disc3;
  }[] = [
    {
      id: 'normal',
      label: t('player.modeNormalShort'),
      desc: t('nav.modeNormalDesc'),
      icon: Disc3,
    },
    {
      id: 'canvas-lyrics',
      label: t('mode.canvasLyrics'),
      desc: t('nav.modeCanvasDesc'),
      icon: Film,
    },
    {
      id: 'lyrics-only',
      label: t('player.modeLyricsShort'),
      desc: t('nav.modeLyricsDesc'),
      icon: Type,
    },
  ];

  const mobileDrawer =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {mobileMenuOpen && (
              <div
                className="fixed inset-0 z-[160] md:hidden"
                role="dialog"
                aria-modal="true"
                aria-label={t('nav.primaryNav')}
                data-testid="mobile-nav-drawer"
              >
                <motion.div
                  initial={settings.reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={settings.reducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={closeMobileMenu}
                  className="absolute inset-0 bg-[#08070D]/85"
                />

                <motion.aside
                  ref={drawerRef}
                  initial={settings.reducedMotion ? false : { x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={settings.reducedMotion ? undefined : { x: '-100%' }}
                  transition={{ type: 'spring', damping: 32, stiffness: 340 }}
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
                  className="relative h-full w-[min(336px,88vw)] bg-gradient-to-b from-[#14111F]/98 via-[#0D0A16]/98 to-[#08070D]/99 border-r border-[#B9AEFF]/15 flex flex-col pt-[max(14px,env(safe-area-inset-top,0px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] shadow-[24px_0_64px_rgba(0,0,0,0.88),0_0_50px_-20px_rgba(74,59,209,0.4)] overflow-hidden"
                >
                  {/* Subtle Top Atmospheric Purple Glow */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-20 -left-16 w-64 h-64 rounded-full opacity-45 blur-3xl"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(121,105,245,0.42) 0%, rgba(74,59,209,0.16) 48%, transparent 75%)',
                    }}
                  />

                  {/* Branded Drawer Header */}
                  <div className="relative z-10 px-4 pb-3.5 border-b border-[#B9AEFF]/12 flex items-center justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        handleReturnHomeStage();
                        closeMobileMenu();
                      }}
                      aria-label={t('nav.returnHome')}
                      className="px-1 min-h-[44px] flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7969F5]/60"
                    >
                      <VybeLogo size="sm" withWordmark />
                    </button>
                    <button
                      ref={drawerCloseBtnRef}
                      type="button"
                      onClick={closeMobileMenu}
                      aria-label={t('nav.closeMenu')}
                      data-testid="mobile-drawer-close-btn"
                      className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-[#21183D]/55 hover:bg-[#4A3BD1]/35 border border-[#B9AEFF]/15 text-[#B9AEFF] hover:text-[#F8F7FF] transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Scrollable Drawer Body */}
                  <div className="relative z-10 flex-1 min-h-0 overflow-y-auto vybe-scroll-purple px-3.5 py-3.5 space-y-5">
                    {/* Personalized User Shortcut */}
                    {user && (
                      <button
                        type="button"
                        onClick={() => {
                          wasMobileDrawerOpenRef.current = false;
                          closeMobileMenu();
                          setAccountModalOpen(true);
                        }}
                        className="w-full rounded-2xl bg-gradient-to-r from-[#21183D]/70 to-[#14111F]/90 hover:from-[#21183D]/90 hover:to-[#21183D]/60 border border-[#7969F5]/25 hover:border-[#7969F5]/50 p-3 flex items-center gap-3 text-left transition-all"
                      >
                        <UserAvatar
                          user={user}
                          sizeClass="w-10 h-10"
                          roundedClass="rounded-xl"
                          textClass="text-sm"
                          className="border border-[#F8F7FF]/20 ring-2 ring-[#7969F5]/30"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-[#F8F7FF] truncate">
                            {user.displayName}
                          </p>
                          <p className="text-[11px] text-[#B9AEFF]/75 truncate flex items-center gap-1.5 mt-0.5">
                            <Music2
                              className={`w-3 h-3 shrink-0 ${
                                spotifyStatus?.authenticated
                                  ? 'text-emerald-400'
                                  : 'text-[#B9AEFF]/45'
                              }`}
                            />
                            <span className="truncate">
                              {spotifyStatus?.authenticated
                                ? spotifyStatus.displayName || t('account.menuSpotifyConnected')
                                : t('account.menuSpotifyDisconnected')}
                            </span>
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#B9AEFF]/65 shrink-0" />
                      </button>
                    )}

                    {/* Primary Destinations */}
                    <nav className="space-y-1" aria-label={t('nav.primaryNav')}>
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
                              duration: 0.18,
                              delay: settings.reducedMotion ? 0 : idx * 0.025,
                            }}
                            onClick={item.onClick}
                            className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                              item.active
                                ? 'bg-[#4A3BD1]/22 border border-[#7969F5]/30 text-[#F8F7FF]'
                                : 'border border-transparent text-[#B9AEFF]/80 hover:bg-[#14111F]/90 hover:text-[#F8F7FF]'
                            }`}
                          >
                            {item.active ? (
                              <span
                                aria-hidden="true"
                                className="w-1 h-4 rounded-full bg-[#7969F5] shrink-0"
                              />
                            ) : null}
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                item.active ? 'text-[#B9AEFF]' : 'text-[#B9AEFF]/65'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </motion.button>
                        );
                      })}
                    </nav>

                    {/* Visual Modes — Clear Non-Truncated Cards */}
                    <div className="pt-4 border-t border-[#B9AEFF]/10 space-y-2">
                      <p className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B9AEFF]/60">
                        {t('nav.visualModes')}
                      </p>
                      <div className="space-y-1.5">
                        {visualModeItems.map((m) => {
                          const Icon = m.icon;
                          const active = settings.visualMode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setHomeSurfaceMode('stage');
                                setVisualMode(m.id);
                                if (m.id !== 'canvas-lyrics') {
                                  navigateTo('home');
                                }
                                closeMobileMenu();
                              }}
                              aria-pressed={active}
                              className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-all border ${
                                active
                                  ? 'bg-[#21183D]/90 border-[#7969F5]/55 text-[#F8F7FF] shadow-[0_6px_20px_rgba(74,59,209,0.25)]'
                                  : 'bg-[#14111F]/65 border-[#B9AEFF]/10 text-[#B9AEFF]/85 hover:bg-[#14111F] hover:text-[#F8F7FF]'
                              }`}
                            >
                              <span
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                  active
                                    ? 'bg-[#4A3BD1] border-[#7969F5]/60 text-[#F8F7FF]'
                                    : 'bg-[#08070D]/60 border-[#B9AEFF]/12 text-[#B9AEFF]/70'
                                }`}
                              >
                                <Icon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold leading-snug text-[#F8F7FF]">
                                  {m.label}
                                </p>
                                <p className="text-[11px] text-[#B9AEFF]/65 leading-tight mt-0.5">
                                  {m.desc}
                                </p>
                              </div>
                              {active && (
                                <Check className="w-4 h-4 text-[#B9AEFF] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {settings.visualMode === 'canvas-lyrics' && (
                        <div className="rounded-xl bg-[#14111F]/90 border border-[#B9AEFF]/14 p-2.5 space-y-2 mt-1.5">
                          <p className="text-[11px] font-medium text-[#B9AEFF]/80 px-1">
                            {t('canvasBg.title')}
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCanvasBackgroundMode('spotify-canvas')}
                              className={`min-h-[42px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-medium transition-colors ${
                                canvasBgMode === 'spotify-canvas'
                                  ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                                  : 'bg-[#08070D]/65 text-[#B9AEFF]/75 hover:text-[#F8F7FF]'
                              }`}
                            >
                              <Film className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t('canvasBg.spotifyCanvas')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCanvasBackgroundMode('reactive')}
                              className={`min-h-[42px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-medium transition-colors ${
                                canvasBgMode === 'reactive'
                                  ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                                  : 'bg-[#08070D]/65 text-[#B9AEFF]/75 hover:text-[#F8F7FF]'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t('canvasBg.reactive')}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Settings & Customization */}
                    <div className="pt-4 border-t border-[#B9AEFF]/10 space-y-1">
                      <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B9AEFF]/60">
                        {t('nav.customizationSection')}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingLayout) setIsEditingLayout(false);
                          cancelPreviewLayoutPreset();
                          navigateTo('settings');
                          closeMobileMenu();
                        }}
                        className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                          activeView === 'settings'
                            ? 'bg-[#4A3BD1]/22 border border-[#7969F5]/30 text-[#F8F7FF]'
                            : 'border border-transparent text-[#B9AEFF]/80 hover:bg-[#14111F]/90 hover:text-[#F8F7FF]'
                        }`}
                      >
                        <Settings className="w-4 h-4 shrink-0 text-[#B9AEFF]/70" />
                        <span className="truncate">{t('nav.appearance')}</span>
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
                        className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[#B9AEFF]/80 hover:bg-[#14111F]/90 hover:text-[#F8F7FF] transition-colors whitespace-nowrap"
                      >
                        <LayoutGrid className="w-4 h-4 shrink-0 text-[#B9AEFF]/70" />
                        <span className="truncate">{t('nav.editLayout')}</span>
                      </button>

                      {user && (
                        <button
                          type="button"
                          onClick={() => {
                            wasMobileDrawerOpenRef.current = false;
                            closeMobileMenu();
                            setAccountModalOpen(true);
                          }}
                          className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[#B9AEFF]/80 hover:bg-[#14111F]/90 hover:text-[#F8F7FF] transition-colors whitespace-nowrap"
                        >
                          <ShieldCheck className="w-4 h-4 shrink-0 text-[#7969F5]" />
                          <span className="truncate">{t('nav.accountSettings')}</span>
                        </button>
                      )}

                      {settings.visibilityMode === 'manual-immersive' && (
                        <button
                          type="button"
                          onClick={() => {
                            closeMobileMenu();
                            hideControlsManually();
                          }}
                          className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[#B9AEFF]/80 hover:bg-[#14111F]/90 hover:text-[#F8F7FF] transition-colors whitespace-nowrap"
                        >
                          <EyeOff className="w-4 h-4 shrink-0 text-[#B9AEFF]/70" />
                          <span className="truncate">{t('nav.hideUi')}</span>
                        </button>
                      )}

                      <PWAInstallTrigger variant="drawer" onAction={closeMobileMenu} />
                    </div>
                  </div>

                  {/* Drawer Footer: Integrated Language Switcher & Restrained Log Out */}
                  <div className="relative z-10 px-3.5 pt-3 border-t border-[#B9AEFF]/12 bg-[#08070D]/80 space-y-2.5 shrink-0">
                    <div className="flex items-center justify-between gap-2 px-1.5">
                      <span className="text-xs text-[#B9AEFF]/70 font-medium">
                        {t('nav.languageLabel')}
                      </span>
                      <div
                        role="group"
                        aria-label={t('nav.languageLabel')}
                        className="inline-flex rounded-xl bg-[#14111F] p-0.5 border border-[#B9AEFF]/15"
                      >
                        <button
                          type="button"
                          onClick={() => updateSettings({ language: 'es' })}
                          aria-pressed={language === 'es'}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            language === 'es'
                              ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                              : 'text-[#B9AEFF]/70 hover:text-[#F8F7FF]'
                          }`}
                        >
                          Español
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSettings({ language: 'en' })}
                          aria-pressed={language === 'en'}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            language === 'en'
                              ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                              : 'text-[#B9AEFF]/70 hover:text-[#F8F7FF]'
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
                        className="w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium text-[#B9AEFF]/75 hover:text-rose-200 hover:bg-rose-500/12 transition-colors whitespace-nowrap"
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

  return (
    <>
      <header
        className={`w-full pl-[max(10px,env(safe-area-inset-left,0px))] pr-[max(10px,env(safe-area-inset-right,0px))] sm:pl-[max(20px,env(safe-area-inset-left,0px))] sm:pr-[max(20px,env(safe-area-inset-right,0px))] lg:pl-[max(28px,env(safe-area-inset-left,0px))] lg:pr-[max(28px,env(safe-area-inset-right,0px))] pt-[max(10px,env(safe-area-inset-top,0px))] sm:pt-[max(14px,env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between gap-1 sm:gap-4 z-30 transition-all duration-300 ${
          isUltraMinimal
            ? 'bg-gradient-to-b from-[#08070D]/55 via-[#08070D]/15 to-transparent'
            : activeView === 'home' && homeSurfaceMode === 'stage' && settings.visualMode === 'normal'
              ? 'bg-gradient-to-b from-[#08070D]/65 via-[#08070D]/25 to-transparent'
              : 'bg-gradient-to-b from-[#08070D]/92 via-[#08070D]/68 to-transparent backdrop-blur-[6px]'
        }`}
        style={
          isUltraMinimal
            ? { textShadow: '0 2px 10px rgba(0, 0, 0, 0.8)' }
            : undefined
        }
      >
        {/* Left: Mobile Hamburger + Wordmark + Desktop Primary Navigation */}
        <div className="flex items-center gap-1 sm:gap-4 lg:gap-6 min-w-0">
          <button
            ref={mobileHamburgerBtnRef}
            type="button"
            data-testid="mobile-hamburger-btn"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={t('nav.openMenu')}
            aria-expanded={mobileMenuOpen}
            className="md:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-xl flex items-center justify-center text-zinc-100 hover:bg-white/12 active:scale-95 transition-all shrink-0"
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
            className={`hidden md:flex items-center gap-3.5 lg:gap-5 text-xs lg:text-sm font-medium transition-opacity duration-300 ${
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

          {/* Mobile quick Search trigger */}
          {!isEditingLayout && (
            <button
              type="button"
              onClick={() => {
                cancelPreviewLayoutPreset();
                navigateTo('search');
              }}
              aria-label={t('nav.search')}
              className={`md:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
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
                isEditingLayout ? 'flex' : 'hidden md:flex'
              } items-center gap-1.5 px-3 md:px-2.5 min-h-[44px] md:min-h-0 md:py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isEditingLayout
                  ? 'bg-white text-zinc-950 font-semibold shadow'
                  : ghostBtnClass
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              {!isUltraMinimal && (
                <span className={isEditingLayout ? 'inline' : 'hidden lg:inline'}>
                  {isEditingLayout ? t('nav.done') : t('nav.editLayout')}
                </span>
              )}
            </button>
          )}

          {settings.visibilityMode === 'manual-immersive' && !isEditingLayout && (
            <button
              type="button"
              onClick={hideControlsManually}
              title={t('nav.hideControls')}
              aria-label={t('nav.hideControls')}
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${ghostBtnClass}`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              {!isUltraMinimal && (
                <span className="hidden lg:inline">{t('nav.hideUi')}</span>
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
            className={`hidden md:flex p-2 rounded-xl transition-colors shrink-0 ${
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
                className={`flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1.5 md:pl-1 md:pr-2 md:py-1 rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  profileOpen
                    ? 'bg-white/20 text-white'
                    : isUltraMinimal
                      ? 'bg-transparent text-white/80 hover:text-white hover:bg-white/[0.08]'
                      : 'vybe-glass-subtle text-zinc-100 hover:bg-white/15'
                }`}
              >
                <UserAvatar
                  user={user}
                  sizeClass="w-7 h-7 md:w-6 md:h-6"
                  roundedClass="rounded-lg"
                  textClass="text-[11px]"
                  className="border border-white/20"
                />
                <span className="hidden lg:inline max-w-[100px] truncate text-xs font-medium">
                  {user.displayName}
                </span>
                <ChevronDown className="hidden md:inline w-3.5 h-3.5 text-zinc-400 shrink-0" />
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
                    <ShieldCheck className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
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
                      className="inline-flex rounded-xl bg-white/[0.06] p-0.5 border border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'es' })}
                        aria-pressed={language === 'es'}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          language === 'es'
                            ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        Español
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'en' })}
                        aria-pressed={language === 'en'}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          language === 'en'
                            ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                            : 'text-zinc-300 hover:text-white'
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

