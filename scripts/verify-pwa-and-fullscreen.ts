import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeFullscreenChromeState,
  exitNativeFullscreen,
  FullscreenDocumentLike,
  getFullscreenElement,
  requestImmersiveNativeFullscreen,
  shouldAutoExitFullscreen,
  supportsNativeFullscreen,
} from '../src/services/fullscreenService';
import {
  BeforeInstallPromptEvent,
  createPWAInstallController,
  detectPWAEnvironment,
  detectStandaloneMode,
  PWAWindowLike,
} from '../src/services/pwaInstallService';
import { computeMobileStatusBarThemeColor } from '../src/services/mediaSessionService';
import { DEFAULT_OBSIDIAN_PALETTE } from '../src/services/colorEngine';
import { translate } from '../src/i18n/translations';

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function testEdgeToEdgeMobileLayoutInvariants() {
  const indexHtml = readWorkspaceFile('index.html');
  assert.ok(
    indexHtml.includes('viewport-fit=cover'),
    'index.html must preserve viewport-fit=cover for mobile edge-to-edge rendering'
  );
  assert.ok(
    indexHtml.includes('name="apple-mobile-web-app-status-bar-style" content="black-translucent"'),
    'index.html must preserve black-translucent iOS status bar style'
  );
  assert.ok(
    indexHtml.includes('name="theme-color" content="#040509"'),
    'index.html theme-color must match root obsidian #040509'
  );

  const indexCss = readWorkspaceFile('src/index.css');
  assert.ok(
    !indexCss.includes('height: 100dvh'),
    'src/index.css must not clamp root html/body/#root to 100dvh'
  );
  assert.ok(
    indexCss.includes('html:fullscreen') && indexCss.includes('height: 100%'),
    'src/index.css must keep root sizing 100% including :fullscreen'
  );

  for (const rel of [
    'src/components/ImmersiveMusicCanvas.tsx',
    'src/components/SpotifyCanvasBackground.tsx',
    'src/components/FullscreenVideoStage.tsx',
    'src/components/VisualModesStage.tsx',
  ]) {
    const src = readWorkspaceFile(rel);
    assert.equal(
      src.includes('w-[100dvw] h-[100dvh]'),
      false,
      `${rel} must not clamp fixed edge-to-edge backdrop layers with w-[100dvw] h-[100dvh]`
    );
  }

  const mobileNp = readWorkspaceFile('src/components/MobileNowPlaying.tsx');
  assert.equal(
    mobileNp.includes('h-[100dvh] min-h-[100dvh]'),
    false,
    'MobileNowPlaying Section 1 must fill full height without 100dvh gap'
  );
  assert.ok(
    mobileNp.includes('env(safe-area-inset-top,0px)') &&
      mobileNp.includes('env(safe-area-inset-bottom,0px)'),
    'MobileNowPlaying interactive header and controls must remain inside safe-area insets'
  );

  const topBar = readWorkspaceFile('src/components/TopBar.tsx');
  assert.equal(
    topBar.includes('max-md:backdrop-blur-[4px]'),
    false,
    'TopBar must not draw a rectangular backdrop-blur top strip seam on mobile'
  );

  assert.equal(
    computeMobileStatusBarThemeColor({
      isAuthenticated: true,
      hasTrack: false,
      activePalette: DEFAULT_OBSIDIAN_PALETTE,
    }),
    '#040509'
  );
}

async function testFullscreenServiceBehavior() {
  let activeEl: Element | null = null;
  let lastOptions: FullscreenOptions | undefined;
  const mockElement = { tagName: 'HTML' } as unknown as Element;

  const doc: FullscreenDocumentLike = {
    fullscreenEnabled: true,
    get fullscreenElement() {
      return activeEl;
    },
    documentElement: {
      requestFullscreen: async (options?: FullscreenOptions) => {
        lastOptions = options;
        activeEl = mockElement;
      },
    },
    exitFullscreen: async () => {
      activeEl = null;
    },
  };

  assert.equal(supportsNativeFullscreen(doc, doc.documentElement), true);
  assert.equal(getFullscreenElement(doc), null);

  const entered = await requestImmersiveNativeFullscreen(doc.documentElement, doc);
  assert.equal(entered, true);
  assert.equal(lastOptions?.navigationUI, 'hide');
  assert.equal(getFullscreenElement(doc), mockElement);

  const exited = await exitNativeFullscreen(doc);
  assert.equal(exited, true);
  assert.equal(getFullscreenElement(doc), null);

  // Fallback when options object throws (older Chromium/WebKit variants)
  let fallbackCalled = 0;
  const fallbackDoc: FullscreenDocumentLike = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: async (options?: FullscreenOptions) => {
        if (options) {
          throw new TypeError('Invalid options');
        }
        fallbackCalled += 1;
      },
    },
  };
  assert.equal(
    await requestImmersiveNativeFullscreen(fallbackDoc.documentElement, fallbackDoc),
    true
  );
  assert.equal(fallbackCalled, 1);

  // Chrome coordination & navigation auto-exit invariants
  assert.deepEqual(
    computeFullscreenChromeState({ isFullscreenActive: true, isUiHidden: false }),
    { hideTopBar: true, hideDesktopSidePanels: true, showExitButton: true }
  );
  assert.deepEqual(
    computeFullscreenChromeState({ isFullscreenActive: false, isUiHidden: false }),
    { hideTopBar: false, hideDesktopSidePanels: false, showExitButton: false }
  );
  assert.equal(
    shouldAutoExitFullscreen({
      isFullscreenActive: true,
      isImmersivePlayerView: false,
      isEditingLayout: false,
    }),
    true,
    'Navigating away from an immersive player view must exit fullscreen'
  );
  assert.equal(
    shouldAutoExitFullscreen({
      isFullscreenActive: true,
      isImmersivePlayerView: true,
      isEditingLayout: true,
    }),
    true,
    'Opening layout editor must exit fullscreen'
  );
}

async function testPWAInstallGlobalCaptureAndPlatforms() {
  // Platform detection accuracy
  const androidChrome = detectPWAEnvironment({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv8l',
    maxTouchPoints: 5,
  });
  assert.equal(androidChrome.platform, 'android');
  assert.equal(androidChrome.browser, 'chrome');
  assert.equal(androidChrome.isAndroid, true);
  assert.equal(androidChrome.isIOS, false);

  const iosSafari = detectPWAEnvironment({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
  });
  assert.equal(iosSafari.platform, 'ios');
  assert.equal(iosSafari.browser, 'safari');
  assert.equal(iosSafari.isIOS, true);

  const windowsEdge = detectPWAEnvironment({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
    platform: 'Win32',
    maxTouchPoints: 0,
  });
  assert.equal(windowsEdge.platform, 'windows');
  assert.equal(windowsEdge.browser, 'edge');
  assert.equal(windowsEdge.isDesktop, true);

  const windowsFirefox = detectPWAEnvironment({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
    platform: 'Win32',
    maxTouchPoints: 0,
  });
  assert.equal(windowsFirefox.platform, 'windows');
  assert.equal(windowsFirefox.browser, 'firefox');

  // Global beforeinstallprompt capture + accept / dismiss flow
  const listeners = new Map<string, Set<EventListener>>();
  const mediaMatches: Record<string, boolean> = {
    '(display-mode: standalone)': false,
    '(display-mode: fullscreen)': false,
    '(display-mode: minimal-ui)': false,
  };
  const mediaListeners = new Map<string, Set<() => void>>();

  const mockWin: PWAWindowLike = {
    navigator: {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
    },
    matchMedia: (query: string) => ({
      get matches() {
        return Boolean(mediaMatches[query]);
      },
      addEventListener: (_type: 'change', listener: () => void) => {
        if (!mediaListeners.has(query)) mediaListeners.set(query, new Set());
        mediaListeners.get(query)!.add(listener);
      },
      removeEventListener: (_type: 'change', listener: () => void) => {
        mediaListeners.get(query)?.delete(listener);
      },
    }),
    addEventListener: (type: string, listener: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener);
    },
  };

  assert.equal(detectStandaloneMode(mockWin), false);

  const controller = createPWAInstallController(mockWin);
  controller.init();
  assert.equal(controller.getSnapshot().canPromptInstall, false);

  let prevented = false;
  let prompted = 0;
  const dismissPromptEvent = {
    preventDefault() {
      prevented = true;
    },
    async prompt() {
      prompted += 1;
    },
    userChoice: Promise.resolve({ outcome: 'dismissed' as const, platform: 'web' }),
  } as unknown as BeforeInstallPromptEvent;

  listeners.get('beforeinstallprompt')?.forEach((fn) => fn(dismissPromptEvent));
  assert.equal(prevented, true, 'beforeinstallprompt must call preventDefault()');
  assert.equal(controller.getSnapshot().canPromptInstall, true);

  const dismissOutcome = await controller.triggerInstall();
  assert.equal(prompted, 1);
  assert.equal(dismissOutcome, 'dismissed');
  assert.equal(controller.getSnapshot().lastPromptOutcome, 'dismissed');
  assert.equal(controller.getSnapshot().isInstalled, false);

  // Re-fire prompt and accept
  const acceptPromptEvent = {
    preventDefault() {},
    async prompt() {},
    userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
  } as unknown as BeforeInstallPromptEvent;
  listeners.get('beforeinstallprompt')?.forEach((fn) => fn(acceptPromptEvent));
  assert.equal(controller.getSnapshot().canPromptInstall, true);

  const acceptOutcome = await controller.triggerInstall();
  assert.equal(acceptOutcome, 'accepted');
  assert.equal(controller.getSnapshot().isInstalled, true);
  assert.equal(controller.getSnapshot().canPromptInstall, false);

  // Standalone display-mode change transition
  mediaMatches['(display-mode: standalone)'] = true;
  mediaListeners.get('(display-mode: standalone)')?.forEach((fn) => fn());
  assert.equal(controller.getSnapshot().isStandalone, true);
  controller.destroy();

  // Ensure main.tsx initializes global PWA capture before React mounts
  const mainTsx = readWorkspaceFile('src/main.tsx');
  assert.ok(
    mainTsx.includes('initPWAInstallCapture()'),
    'src/main.tsx must initialize global PWA install capture on startup'
  );
}

function testSettingsInstallSectionAndManifestHardening() {
  const settingsView = readWorkspaceFile('src/components/views/SettingsView.tsx');
  assert.ok(
    settingsView.includes('PWAInstallSettingsSection'),
    'SettingsView must render PWAInstallSettingsSection'
  );

  const pwaControl = readWorkspaceFile('src/components/PWAInstallControl.tsx');
  assert.ok(
    pwaControl.includes('/pwa-192x192.png?v=2') &&
      pwaControl.includes('settings-install-vybe-section'),
    'PWAInstallSettingsSection must display VYBE real icon and settings section'
  );
  assert.equal(
    pwaControl.toLowerCase().includes('.exe'),
    false,
    'PWA UI must never falsely describe PWA installation as an .exe installer'
  );

  // Localization sanity checks
  assert.equal(translate('es', 'pwa.settingsTitle'), 'Instalar VYBE');
  assert.equal(translate('en', 'pwa.settingsTitle'), 'Install VYBE');

  // Manifest, icons & SW safety
  const viteConfig = readWorkspaceFile('vite.config.ts');
  assert.ok(
    viteConfig.includes("theme_color: '#040509'") &&
      viteConfig.includes("background_color: '#040509'"),
    'vite.config.ts manifest must align theme_color & background_color with #040509'
  );
  assert.ok(
    viteConfig.includes("url.pathname.startsWith('/api/')") &&
      viteConfig.includes("url.pathname.startsWith('/auth/')") &&
      viteConfig.includes("url.hostname === 'accounts.google.com'") &&
      viteConfig.includes("url.hostname === 'accounts.spotify.com'"),
    'Service Worker runtimeCaching must force NetworkOnly for auth, Spotify, and backend APIs'
  );

  for (const iconFile of [
    'public/pwa-192x192.png',
    'public/pwa-256x256.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-192x192.png',
    'public/pwa-maskable-512x512.png',
    'public/apple-touch-icon.png',
  ]) {
    const stat = fs.statSync(path.resolve(process.cwd(), iconFile));
    assert.ok(stat.size > 0, `${iconFile} must exist and be non-empty`);
  }

  const registerSw = readWorkspaceFile('src/pwa/registerSW.ts');
  assert.equal(
    registerSw.includes('location.reload'),
    false,
    'Service worker update registration must never force-reload mid-playback'
  );
}

async function main() {
  testEdgeToEdgeMobileLayoutInvariants();
  await testFullscreenServiceBehavior();
  await testPWAInstallGlobalCaptureAndPlatforms();
  testSettingsInstallSectionAndManifestHardening();
  console.log('ALL PWA INSTALL & EDGE-TO-EDGE FULLSCREEN CHECKS PASSED');
}

void main();
