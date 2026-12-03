import { ArrowLeft, EyeOff, Search, Settings, X } from 'lucide-react';
import { useVybe } from '../context/VybeContext';

export function TopBar() {
  const {
    activeView,
    canGoBack,
    goBack,
    navigateTo,
    searchQuery,
    setSearchQuery,
    settings,
    hideControlsManually,
  } = useVybe();

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (activeView !== 'search') {
      navigateTo('search');
    }
  };

  return (
    <header className="w-full px-5 sm:px-7 pt-3.5 pb-1 flex items-center justify-between gap-4 z-30">
      {/* Left: Minimal Brand Wordmark + Back + Nav */}
      <div className="flex items-center gap-5 shrink-0">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="font-display text-base sm:text-lg font-semibold tracking-[0.2em] text-white/95 hover:text-white transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md px-1"
        >
          VYBE
        </button>

        {canGoBack && activeView !== 'home' && (
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        )}

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-4 text-xs sm:text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'home'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            Explore
          </button>
          <button
            type="button"
            onClick={() => navigateTo('search')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'search'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => navigateTo('library')}
            className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b ${
              activeView === 'library' || activeView === 'playlist'
                ? 'text-white border-white/75'
                : 'text-zinc-300/75 border-transparent hover:text-white'
            }`}
          >
            Library
          </button>
        </nav>
      </div>

      {/* Right: Compact Search + Immersive Hide + Settings */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="relative w-44 sm:w-60">
          <Search
            className="w-3.5 h-3.5 text-zinc-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            onFocus={() => {
              if (activeView !== 'search' && searchQuery.trim().length > 0) {
                navigateTo('search');
              }
            }}
            placeholder="Search..."
            aria-label="Global music search"
            className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs text-zinc-100 placeholder:text-zinc-400 vybe-glass-subtle focus:outline-none focus:ring-1 focus:ring-white/30 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-0.5"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {settings.visibilityMode === 'manual-immersive' && (
          <button
            type="button"
            onClick={hideControlsManually}
            title="Hide interface controls (Immersive Mode)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-200 vybe-glass-subtle hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Hide UI</span>
          </button>
        )}

        <button
          type="button"
          onClick={() =>
            navigateTo(activeView === 'settings' ? 'home' : 'settings')
          }
          aria-label="Open settings"
          className={`p-2 rounded-xl vybe-glass-subtle transition-colors shrink-0 ${
            activeView === 'settings'
              ? 'bg-white/20 text-white'
              : 'text-zinc-200/85 hover:text-white hover:bg-white/15'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
