import { registerSW } from 'virtual:pwa-register';

let swInitialized = false;

export function initVybeServiceWorker(): void {
  if (swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swInitialized = true;

  let activeRegistration: ServiceWorkerRegistration | undefined;

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      activeRegistration = registration;
      // Check periodically for updated builds (every 45 minutes)
      window.setInterval(() => {
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      }, 45 * 60 * 1000);
    },
    onRegisterError() {
      // Service worker registration may fail silently in restricted private frames
    },
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && activeRegistration && navigator.onLine) {
        void activeRegistration.update().catch(() => {});
      }
    });
  }
}
