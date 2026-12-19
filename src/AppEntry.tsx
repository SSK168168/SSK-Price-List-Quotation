import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PageLoadingSkeleton } from './components/PageLoadingSkeleton';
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
    return saved ? (JSON.parse(saved) as UserAccount) : null;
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
    try {
      localStorage.setItem('sskTheme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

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

  const handleLoginSuccess = useCallback((loggedInUser: UserAccount) => {
    try {
      localStorage.setItem('sskUser', JSON.stringify(loggedInUser));
    } catch {
      // ignore
    }
    void loadWorkspaceAppModule();
    setUser(loggedInUser);
  }, []);

  const handleSessionCleared = useCallback(() => {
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
        <div className="h-dvh w-full bg-[#F4F6F9] dark:bg-[#0B111B] p-4 sm:p-6 overflow-hidden">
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
