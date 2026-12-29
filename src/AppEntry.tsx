import { Component, type ErrorInfo, type ReactNode, Suspense, lazy, useCallback, useEffect, useState } from 'react';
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
import {
  detectIOSDevice,
  isStandaloneDisplayMode,
  resolveIOSHeaderTopOffsetPx,
} from './shared/pwaHelpers';
import type { UserAccount } from './shared/types';

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
}

class WorkspaceErrorBoundary extends Component<
  { children: ReactNode },
  WorkspaceErrorBoundaryState
> {
  state: WorkspaceErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WorkspaceErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Workspace runtime error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#F5F5F7] dark:bg-[#161618] p-4">
        <div className="macos-sheet max-w-md w-full p-6 text-center space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              เกิดข้อผิดพลาดในการแสดงผลหน้าทำงาน
            </h2>
            <p className="text-xs text-[var(--macos-text-secondary)] leading-relaxed">
              ระบบพบข้อมูลหรือสถานะผิดปกติ สามารถกดรีโหลดหน้าจอเพื่อกู้คืนการใช้งานได้ทันที (ข้อมูลที่บันทึกไว้แล้วไม่สูญหาย)
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="macos-btn-primary"
            >
              โหลดหน้าใหม่
            </button>
            <button
              type="button"
              onClick={() => {
                clearCachedSnapshot();
                window.location.reload();
              }}
              className="macos-btn-secondary"
            >
              ล้างแคชแล้วโหลดใหม่
            </button>
          </div>
        </div>
      </div>
    );
  }
}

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

  // Mark <html> when running as an installed Home Screen / standalone PWA and compute
  // safe header top clearance across all iPhone models (SE, Notch, Dynamic Island) & iOS 26+.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const fullscreenQuery = window.matchMedia?.('(display-mode: fullscreen)');
    const measureSafeAreaTopPx = (): number => {
      const probe = document.createElement('div');
      probe.style.position = 'fixed';
      probe.style.top = '0';
      probe.style.left = '0';
      probe.style.width = '0';
      probe.style.height = '0';
      probe.style.visibility = 'hidden';
      probe.style.pointerEvents = 'none';
      probe.style.paddingTop = 'env(safe-area-inset-top, 0px)';
      document.body.appendChild(probe);
      const px = Number.parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
      probe.remove();
      return px;
    };
    const updateStandaloneClass = () => {
      const root = document.documentElement;
      const navStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone;
      const isStandalone = isStandaloneDisplayMode(
        Boolean(standaloneQuery?.matches || fullscreenQuery?.matches),
        navStandalone
      );
      const isIOS = detectIOSDevice(
        window.navigator.userAgent,
        window.navigator.maxTouchPoints,
        window.navigator.platform
      );
      root.classList.toggle('is-standalone', isStandalone);
      root.classList.toggle('is-ios-standalone', isIOS && isStandalone);
      if (isIOS && isStandalone) {
        const offsetPx = resolveIOSHeaderTopOffsetPx({
          isIOS,
          isStandalone,
          safeAreaTopPx: measureSafeAreaTopPx(),
          viewportWidthPx: window.innerWidth,
        });
        root.style.setProperty('--header-safe-top', `${offsetPx}px`);
      } else {
        root.style.removeProperty('--header-safe-top');
      }
    };
    updateStandaloneClass();
    // Re-measure once after layout settles in case WebKit reports 0px on initial standalone frame
    const settleTimer = window.setTimeout(updateStandaloneClass, 180);
    window.addEventListener('resize', updateStandaloneClass);
    window.addEventListener('orientationchange', updateStandaloneClass);
    standaloneQuery?.addEventListener?.('change', updateStandaloneClass);
    fullscreenQuery?.addEventListener?.('change', updateStandaloneClass);
    return () => {
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', updateStandaloneClass);
      window.removeEventListener('orientationchange', updateStandaloneClass);
      standaloneQuery?.removeEventListener?.('change', updateStandaloneClass);
      fullscreenQuery?.removeEventListener?.('change', updateStandaloneClass);
    };
  }, []);

  // Preload workspace chunk once user focuses/submits the login form rather than eagerly on unauthenticated load
  const handleWarmWorkspace = useCallback(() => {
    void loadWorkspaceAppModule();
  }, []);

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
      <div onFocusCapture={handleWarmWorkspace}>
        <div className="ios-status-bar-strip" aria-hidden="true" />
        <LoginView
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onLoginSuccess={handleLoginSuccess}
        />
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <WorkspaceErrorBoundary>
      <div className="ios-status-bar-strip" aria-hidden="true" />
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
    </WorkspaceErrorBoundary>
  );
}
