import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  initializeAuth,
  getAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

let auth: Auth | null = null;
try {
  const app: FirebaseApp =
    getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  try {
    // Avoid default indexedDBLocalPersistence which causes continuous 1-second DB_TIMEOUT polling warnings in iframes/sandboxes
    auth = initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    auth = getAuth(app);
  }
} catch {
  auth = null;
}

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_SHEETS_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Access token is cached strictly in JS memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthUnavailable?: (user: User | null) => void
) {
  if (!auth) {
    onAuthUnavailable?.(null);
    return () => {};
  }
  return onAuthStateChanged(
    auth,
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
    (_error) => {
      onAuthUnavailable?.(null);
    }
  );
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  if (!auth) {
    throw new Error('ระบบยืนยันตัวตน Google ไม่พร้อมใช้งานในโหมดนี้');
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เข้าถึง Google Sheets จากหน้าต่างเข้าสู่ระบบ');
    }
    cachedAccessToken = credential.accessToken;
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
  if (auth) {
    await auth.signOut();
  }
}
