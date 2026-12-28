import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PageLoadingSkeleton } from './components/PageLoadingSkeleton';
import {
  clearSessionToken,
  getSessionToken,
  setSessionToken,
} from './services/sessionAuth';
import { clearCachedSnapshot } from './services/snapshotCache';
import { normalizeRoleName } from './shared/quotationMath';
import { isStandaloneDisplayMode } from './shared/pwaHelpers';
import type { UserAccount } from './shared/types';

let appModulePromise: Promise<typeof import('./App')> | null = null;
function loadWorkspaceAppModule() {
  if (!appModulePromise) {
    appModulePromise = import('./App');
  }
  return appModulePromise;
}

const WorkspaceApp = lazy(() => loadWorkspaceAppModule());

function readStoredDarkMode(): boolean {
  try {
    const saved = localStorage.getItem('sskTheme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

function readStoredUser(): UserAccount | null {
  try {
    const saved = localStorage.getItem('sskUser');
    if (!saved) return null;
    if (!getSessionToken()) {
      localStorage.removeItem('sskUser');
      clearCachedSnapshot();
      return null;
    }
    const parsed = JSON.parse(saved) as UserAccount;
    const normalized: UserAccount = { ...parsed, role: normalizeRoleName(parsed.role) };
    if (normalized.role !== parsed.role) {
      try {
        localStorage.setItem('sskUser', JSON.stringify(normalized));
      } catch {
        // ignore storage errors
      }
    }
    return normalized;
  } catch {
    return null;
  }
}

// Kick off workspace bundle fetch immediately when an existing session is detected
if (typeof window !== 'undefined' && readStoredUser()) {
  void loadWorkspaceAppModule();
}

export function AppEntry() {
  const [user, setUser] = useState<UserAccount | null>(() => readStoredUser());
  const [isDark, setIsDark] = useState<boolean>(() => readStoredDarkMode());

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const themeHex = isDark ? '#15181E' : '#F9FAFC';
    root.style.backgroundColor = themeHex;
    if (document.body) {
      document.body.style.backgroundColor = themeHex;
    }
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', themeHex);
    });
    try {
      localStorage.setItem('sskTheme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Mark <html> when running as an installed Home Screen / standalone PWA (fixes iOS 18 WebKit 100dvh chin gap)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const fullscreenQuery = window.matchMedia?.('(display-mode: fullscreen)');
    const updateStandaloneClass = () => {
      const navStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone;
      const isStandalone = isStandaloneDisplayMode(
        Boolean(standaloneQuery?.matches || fullscreenQuery?.matches),
        navStandalone
      );
      document.documentElement.classList.toggle('is-standalone', isStandalone);
    };
    updateStandaloneClass();
    standaloneQuery?.addEventListener?.('change', updateStandaloneClass);
    fullscreenQuery?.addEventListener?.('change', updateStandaloneClass);
    return () => {
      standaloneQuery?.removeEventListener?.('change', updateStandaloneClass);
      fullscreenQuery?.removeEventListener?.('change', updateStandaloneClass);
    };
  }, []);

  // Warm the main workspace chunk gently in idle time while user is on the login screen
  useEffect(() => {
    if (user || typeof window === 'undefined') return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => {
        void loadWorkspaceAppModule();
      }, { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => {
      void loadWorkspaceAppModule();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [user]);

  const handleLoginSuccess = useCallback((loggedInUser: UserAccount, sessionToken?: string) => {
    setSessionToken(sessionToken);
    clearCachedSnapshot();
    const normalizedUser: UserAccount = {
      ...loggedInUser,
      role: normalizeRoleName(loggedInUser.role),
    };
    try {
      localStorage.setItem('sskUser', JSON.stringify(normalizedUser));
    } catch {
      // ignore
    }
    void loadWorkspaceAppModule();
    setUser(normalizedUser);
  }, []);

  const handleSessionCleared = useCallback(() => {
    clearSessionToken();
    clearCachedSnapshot();
    setUser(null);
  }, []);

  if (!user) {
    return (
      <>
        <LoginView
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onLoginSuccess={handleLoginSuccess}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="app-shell-viewport w-full bg-[#F5F5F7] dark:bg-[#161618] p-4 sm:p-6 overflow-hidden">
          <PageLoadingSkeleton activePage="home" />
        </div>
      }
    >
      <WorkspaceApp
        initialUser={user}
        isDarkExternal={isDark}
        onToggleThemeExternal={() => setIsDark((d) => !d)}
        onSessionCleared={handleSessionCleared}
      />
    </Suspense>
  );
}
