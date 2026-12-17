import { useCallback, useEffect, useState } from 'react';
import { isGasRuntime } from '../services/gasBridge';
import {
  detectIOSDevice,
  isStandaloneDisplayMode,
  resolveInstallMode,
  type InstallMode,
} from '../shared/pwaHelpers';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isStandaloneDisplayMode(
      window.matchMedia?.('(display-mode: standalone)').matches ?? false,
      (window.navigator as unknown as { standalone?: boolean }).standalone
    );
  });
  const [isIOS, setIsIOS] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return detectIOSDevice(
      window.navigator.userAgent,
      window.navigator.maxTouchPoints,
      window.navigator.platform
    );
  });
  const isGas = typeof window !== 'undefined' ? isGasRuntime() : false;

  useEffect(() => {
    const media = window.matchMedia?.('(display-mode: standalone)');
    const syncStandalone = () => {
      setIsInstalled(
        isStandaloneDisplayMode(
          media?.matches ?? false,
          (window.navigator as unknown as { standalone?: boolean }).standalone
        )
      );
    };
    syncStandalone();

    setIsIOS(
      detectIOSDevice(
        window.navigator.userAgent,
        window.navigator.maxTouchPoints,
        window.navigator.platform
      )
    );

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    media?.addEventListener?.('change', syncStandalone);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      media?.removeEventListener?.('change', syncStandalone);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const installMode: InstallMode = resolveInstallMode({
    isInstalled,
    hasDeferredPrompt: Boolean(deferredPrompt),
    isIOS,
    isGas,
  });

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isGas,
    installMode,
    install,
  };
}
