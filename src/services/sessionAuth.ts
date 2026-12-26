export const SESSION_TOKEN_HEADER = 'x-session-token';
export const SESSION_TOKEN_STORAGE_KEY = 'sskSessionToken';

let memorySessionToken: string | null = null;

export function getSessionToken(): string {
  if (memorySessionToken) return memorySessionToken;
  if (typeof window === 'undefined') return '';
  try {
    const stored = String(window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '').trim();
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
    if (clean) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSessionToken(): void {
  setSessionToken(null);
}
