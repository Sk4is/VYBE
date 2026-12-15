import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  getPWAInstallSnapshot,
  initPWAInstallCapture,
  PWAInstallOutcome,
  subscribePWAInstall,
  triggerPWAInstall,
} from '../services/pwaInstallService';

export function usePWAInstall() {
  useEffect(() => {
    initPWAInstallCapture();
  }, []);

  const snapshot = useSyncExternalStore(
    subscribePWAInstall,
    getPWAInstallSnapshot,
    getPWAInstallSnapshot
  );

  const install = useCallback((): Promise<PWAInstallOutcome> => {
    return triggerPWAInstall();
  }, []);

  return {
    ...snapshot,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
