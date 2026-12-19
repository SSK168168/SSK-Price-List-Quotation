import type { Auth, User } from 'firebase/auth';

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const GOOGLE_AUTH_LINKED_KEY = 'sskGoogleAuthLinked';

let isSigningIn = false;
// Access token is cached strictly in JS memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedAuthPromise: Promise<{
  auth: Auth | null;
  GoogleAuthProvider: typeof import('firebase/auth').GoogleAuthProvider;
  signInWithPopup: typeof import('firebase/auth').signInWithPopup;
  onAuthStateChanged: typeof import('firebase/auth').onAuthStateChanged;
} | null> | null = null;

function isGoogleAuthPreviouslyLinked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GOOGLE_AUTH_LINKED_KEY) === '1';
  } catch {
    return false;
  }
}

function setGoogleAuthLinkedFlag(linked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (linked) {
      window.localStorage.setItem(GOOGLE_AUTH_LINKED_KEY, '1');
    } else {
      window.localStorage.removeItem(GOOGLE_AUTH_LINKED_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function loadFirebaseAuthRuntime() {
  if (!cachedAuthPromise) {
    cachedAuthPromise = (async () => {
      try {
        const [{ initializeApp, getApps }, firebaseAuth, configMod] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
          import('../../firebase-applet-config.json'),
        ]);
        const firebaseConfig = configMod.default;
        const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
        let auth: Auth | null = null;
        try {
          // Avoid default indexedDBLocalPersistence which causes continuous 1-second DB_TIMEOUT polling warnings in iframes/sandboxes
          auth = firebaseAuth.initializeAuth(app, {
            popupRedirectResolver: firebaseAuth.browserPopupRedirectResolver,
            persistence: [
              firebaseAuth.browserLocalPersistence,
              firebaseAuth.browserSessionPersistence,
              firebaseAuth.inMemoryPersistence,
            ],
          });
        } catch {
          auth = firebaseAuth.getAuth(app);
        }
        return {
          auth,
          GoogleAuthProvider: firebaseAuth.GoogleAuthProvider,
          signInWithPopup: firebaseAuth.signInWithPopup,
          onAuthStateChanged: firebaseAuth.onAuthStateChanged,
        };
      } catch {
        return null;
      }
    })();
  }
  return cachedAuthPromise;
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthUnavailable?: (user: User | null) => void
) {
  if (!isGoogleAuthPreviouslyLinked()) {
    onAuthUnavailable?.(null);
    return () => {};
  }

  let disposed = false;
  let unsubscribeInner: (() => void) | null = null;

  void loadFirebaseAuthRuntime().then((runtime) => {
    if (disposed) return;
    if (!runtime?.auth) {
      onAuthUnavailable?.(null);
      return;
    }
    unsubscribeInner = runtime.onAuthStateChanged(
      runtime.auth,
      (user) => {
        if (user && cachedAccessToken) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          if (!user) {
            cachedAccessToken = null;
          }
          onAuthUnavailable?.(user);
        }
      },
      () => {
        onAuthUnavailable?.(null);
      }
    );
  });

  return () => {
    disposed = true;
    unsubscribeInner?.();
  };
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  const runtime = await loadFirebaseAuthRuntime();
  if (!runtime?.auth) {
    throw new Error('ระบบยืนยันตัวตน Google ไม่พร้อมใช้งานในโหมดนี้');
  }
  const provider = new runtime.GoogleAuthProvider();
  for (const scope of GOOGLE_SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  isSigningIn = true;
  try {
    const result = await runtime.signInWithPopup(runtime.auth, provider);
    const credential = runtime.GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เข้าถึง Google Sheets จากหน้าต่างเข้าสู่ระบบ');
    }
    cachedAccessToken = credential.accessToken;
    setGoogleAuthLinkedFlag(true);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function invalidateGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  setGoogleAuthLinkedFlag(false);
  const runtime = cachedAuthPromise ? await cachedAuthPromise : null;
  if (runtime?.auth) {
    await runtime.auth.signOut();
  }
}
