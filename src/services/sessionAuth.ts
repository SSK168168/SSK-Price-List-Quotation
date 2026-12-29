export const SESSION_TOKEN_HEADER = 'x-session-token';
export const SESSION_TOKEN_STORAGE_KEY = 'sskSessionToken';

let memorySessionToken: string | null = null;

export function getSessionToken(): string {
  if (memorySessionToken) return memorySessionToken;
  if (typeof window === 'undefined') return '';
  try {
    try {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      // ignore localStorage cleanup errors
    }
    const stored = String(window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '').trim();
    if (stored) {
      memorySessionToken = stored;
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function setSessionToken(token: string | null | undefined): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  memorySessionToken = clean || null;
  if (typeof window === 'undefined') return;
  try {
    try {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      // ignore localStorage cleanup errors
    }
    if (clean) {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSessionToken(): void {
  setSessionToken(null);
}
