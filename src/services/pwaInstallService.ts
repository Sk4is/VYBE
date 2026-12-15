export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PWAPlatform =
  | 'android'
  | 'ios'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'unknown';

export type PWABrowser =
  | 'edge'
  | 'chrome'
  | 'samsung'
  | 'safari'
  | 'firefox'
  | 'other';

export type PWAInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface PWAEnvironmentInfo {
  platform: PWAPlatform;
  browser: PWABrowser;
  isIOS: boolean;
  isAndroid: boolean;
  isDesktop: boolean;
}

export interface PWAInstallSnapshot extends PWAEnvironmentInfo {
  canPromptInstall: boolean;
  isInstalled: boolean;
  isStandalone: boolean;
  isPrompting: boolean;
  lastPromptOutcome: 'accepted' | 'dismissed' | null;
}

export interface PWAWindowLike {
  navigator?: {
    userAgent?: string;
    platform?: string;
    maxTouchPoints?: number;
    standalone?: boolean;
  };
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?: (type: 'change', listener: () => void) => void;
    removeEventListener?: (type: 'change', listener: () => void) => void;
  };
  addEventListener: (type: string, listener: EventListener) => void;
  removeEventListener: (type: string, listener: EventListener) => void;
}

export function detectStandaloneMode(
  win: PWAWindowLike | null | undefined = typeof window !== 'undefined'
    ? (window as unknown as PWAWindowLike)
    : null
): boolean {
  if (!win) return false;
  const matchesQuery = (query: string) =>
    Boolean(win.matchMedia?.(query)?.matches);

  return (
    matchesQuery('(display-mode: standalone)') ||
    matchesQuery('(display-mode: fullscreen)') ||
    matchesQuery('(display-mode: minimal-ui)') ||
    win.navigator?.standalone === true
  );
}

export function detectPWAEnvironment(params?: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}): PWAEnvironmentInfo {
  const nav =
    typeof window !== 'undefined' ? window.navigator : undefined;
  const ua = (params?.userAgent ?? nav?.userAgent ?? '').toLowerCase();
  const navPlatform = params?.platform ?? nav?.platform ?? '';
  const maxTouchPoints = params?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0;

  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (navPlatform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = /android/.test(ua);

  let platform: PWAPlatform = 'unknown';
  if (isIOS) {
    platform = 'ios';
  } else if (isAndroid) {
    platform = 'android';
  } else if (/windows|win32|win64|wow64/.test(ua) || /win/i.test(navPlatform)) {
    platform = 'windows';
  } else if (/macintosh|mac os x/.test(ua) || /mac/i.test(navPlatform)) {
    platform = 'macos';
  } else if (/linux|x11|cros/.test(ua)) {
    platform = 'linux';
  }

  let browser: PWABrowser = 'other';
  if (/edg\/|edga\/|edgios\//.test(ua)) {
    browser = 'edge';
  } else if (/samsungbrowser\//.test(ua)) {
    browser = 'samsung';
  } else if (/firefox\/|fxios\//.test(ua)) {
    browser = 'firefox';
  } else if (/chrome\/|crios\//.test(ua) && !/opr\/|opera\//.test(ua)) {
    browser = 'chrome';
  } else if (/safari\//.test(ua) && !/chrome\/|crios\/|android/.test(ua)) {
    browser = 'safari';
  } else if (isIOS && /applewebkit/.test(ua)) {
    browser = 'safari';
  }

  return {
    platform,
    browser,
    isIOS,
    isAndroid,
    isDesktop: !isIOS && !isAndroid,
  };
}

export function createPWAInstallController(win?: PWAWindowLike | null) {
  let initialized = false;
  let deferredPrompt: BeforeInstallPromptEvent | null = null;
  let isStandalone = detectStandaloneMode(win);
  let isInstalled = isStandalone;
  let isPrompting = false;
  let lastPromptOutcome: 'accepted' | 'dismissed' | null = null;
  const env = detectPWAEnvironment({
    userAgent: win?.navigator?.userAgent,
    platform: win?.navigator?.platform,
    maxTouchPoints: win?.navigator?.maxTouchPoints,
  });

  const listeners = new Set<() => void>();

  let cachedSnapshot: PWAInstallSnapshot = {
    ...env,
    canPromptInstall: false,
    isInstalled,
    isStandalone,
    isPrompting,
    lastPromptOutcome,
  };

  const emit = () => {
    cachedSnapshot = {
      ...env,
      canPromptInstall: Boolean(deferredPrompt),
      isInstalled,
      isStandalone,
      isPrompting,
      lastPromptOutcome,
    };
    listeners.forEach((listener) => listener());
  };

  const syncStandalone = () => {
    const nextStandalone = detectStandaloneMode(win);
    const nextInstalled = nextStandalone || isInstalled;
    if (nextStandalone !== isStandalone || nextInstalled !== isInstalled) {
      isStandalone = nextStandalone;
      isInstalled = nextInstalled;
      if (nextStandalone) {
        deferredPrompt = null;
      }
      emit();
    }
  };

  const onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    lastPromptOutcome = null;
    emit();
  };

  const onAppInstalled = () => {
    deferredPrompt = null;
    isInstalled = true;
    isStandalone = detectStandaloneMode(win);
    isPrompting = false;
    lastPromptOutcome = 'accepted';
    emit();
  };

  const init = () => {
    if (initialized || !win) return;
    initialized = true;
    syncStandalone();

    win.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    win.addEventListener('appinstalled', onAppInstalled);

    const mqStandalone = win.matchMedia?.('(display-mode: standalone)');
    const mqFullscreen = win.matchMedia?.('(display-mode: fullscreen)');
    const mqMinimal = win.matchMedia?.('(display-mode: minimal-ui)');
    mqStandalone?.addEventListener?.('change', syncStandalone);
    mqFullscreen?.addEventListener?.('change', syncStandalone);
    mqMinimal?.addEventListener?.('change', syncStandalone);
  };

  const destroy = () => {
    if (!initialized || !win) return;
    initialized = false;
    win.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    win.removeEventListener('appinstalled', onAppInstalled);

    const mqStandalone = win.matchMedia?.('(display-mode: standalone)');
    const mqFullscreen = win.matchMedia?.('(display-mode: fullscreen)');
    const mqMinimal = win.matchMedia?.('(display-mode: minimal-ui)');
    mqStandalone?.removeEventListener?.('change', syncStandalone);
    mqFullscreen?.removeEventListener?.('change', syncStandalone);
    mqMinimal?.removeEventListener?.('change', syncStandalone);
  };

  const triggerInstall = async (): Promise<PWAInstallOutcome> => {
    const promptEvent = deferredPrompt;
    if (!promptEvent || isPrompting) {
      return 'unavailable';
    }
    isPrompting = true;
    emit();
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      deferredPrompt = null;
      isPrompting = false;
      if (outcome === 'accepted') {
        isInstalled = true;
        lastPromptOutcome = 'accepted';
        emit();
        return 'accepted';
      }
      lastPromptOutcome = 'dismissed';
      emit();
      return 'dismissed';
    } catch {
      deferredPrompt = null;
      isPrompting = false;
      emit();
      return 'unavailable';
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const getSnapshot = (): PWAInstallSnapshot => cachedSnapshot;

  return {
    init,
    destroy,
    triggerInstall,
    subscribe,
    getSnapshot,
  };
}

const globalController = createPWAInstallController(
  typeof window !== 'undefined'
    ? (window as unknown as PWAWindowLike)
    : null
);

// Immediately attach global listeners on module import so early beforeinstallprompt events are never missed
globalController.init();

export function initPWAInstallCapture(): void {
  globalController.init();
}

export function subscribePWAInstall(listener: () => void): () => void {
  return globalController.subscribe(listener);
}

export function getPWAInstallSnapshot(): PWAInstallSnapshot {
  return globalController.getSnapshot();
}

export function triggerPWAInstall(): Promise<PWAInstallOutcome> {
  return globalController.triggerInstall();
}
