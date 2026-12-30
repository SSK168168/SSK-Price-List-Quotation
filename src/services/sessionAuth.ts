export const SESSION_TOKEN_HEADER = 'x-session-token';
export const RENEWED_SESSION_TOKEN_HEADER = 'x-renewed-session-token';
export const SESSION_TOKEN_STORAGE_KEY = 'sskSessionToken';

let memorySessionToken: string | null = null;
let sessionGeneration = 0;

function decodeBase64UrlToUtf8(segment: string): string | null {
  const clean = String(segment || '').trim();
  if (!clean || !/^[A-Za-z0-9\-_]+$/.test(clean)) return null;
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = `${clean.replace(/-/g, '+').replace(/_/g, '/')}${'='.repeat(padLen)}`;
  try {
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8').decode(bytes);
      }
      return binary;
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
  } catch {
    return null;
  }
  return null;
}

export function decodeSessionTokenSubject(token: string | null | undefined): string {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean) return '';
  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== 'ssk1' || !parts[1] || !parts[2]) {
    return '';
  }
  const jsonText = decodeBase64UrlToUtf8(parts[1]);
  if (!jsonText) return '';
  try {
    const parsed = JSON.parse(jsonText) as { sub?: unknown };
    return typeof parsed?.sub === 'string' ? parsed.sub.trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

export function getSessionGeneration(): number {
  return sessionGeneration;
}

export function getSessionToken(): string {
  if (memorySessionToken) return memorySessionToken;
  if (typeof window === 'undefined') return '';
  try {
    const storedLocal = String(window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '').trim();
    if (storedLocal) {
      memorySessionToken = storedLocal;
      return storedLocal;
    }
    const storedSession = String(window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '').trim();
    if (storedSession) {
      memorySessionToken = storedSession;
      try {
        window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, storedSession);
        window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      } catch {
        // ignore migration errors
      }
      return storedSession;
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function setSessionToken(token: string | null | undefined): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  memorySessionToken = clean || null;
  sessionGeneration += 1;
  if (typeof window === 'undefined') return;
  try {
    if (clean) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
      try {
        window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      } catch {
        // ignore
      }
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      try {
        window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSessionToken(): void {
  setSessionToken(null);
}

function readStoredUsernameLower(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem('sskUser');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { username?: unknown };
    return typeof parsed?.username === 'string' ? parsed.username.trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

export function applyRenewedSessionToken(
  renewedToken: unknown,
  context: {
    requestToken: string;
    requestGeneration: number;
    expectedUsername?: string;
  }
): boolean {
  const cleanRenewed = typeof renewedToken === 'string' ? renewedToken.trim() : '';
  if (!cleanRenewed || !cleanRenewed.startsWith('ssk1.')) return false;
  const reqToken = typeof context.requestToken === 'string' ? context.requestToken.trim() : '';
  if (!reqToken) return false;

  // Reject stale responses if user logged out, switched accounts, or token already rotated
  if (sessionGeneration !== context.requestGeneration) return false;
  const currentToken = getSessionToken();
  if (!currentToken || currentToken !== reqToken) return false;

  // Require subject claim of renewed token to match the original token & active user
  const requestSub = decodeSessionTokenSubject(reqToken);
  const renewedSub = decodeSessionTokenSubject(cleanRenewed);
  if (!requestSub || !renewedSub || requestSub !== renewedSub) return false;

  const expectedUser =
    typeof context.expectedUsername === 'string'
      ? context.expectedUsername.trim().toLowerCase()
      : '';
  if (expectedUser && renewedSub !== expectedUser) return false;

  const storedUser = readStoredUsernameLower();
  if (storedUser && renewedSub !== storedUser) return false;

  setSessionToken(cleanRenewed);
  return true;
}

export function resetSessionMemoryForTest(): void {
  memorySessionToken = null;
}
