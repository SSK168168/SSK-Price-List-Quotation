export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export function initGoogleAuth(
  _onAuthSuccess?: (user: unknown, token: string) => void,
  onAuthUnavailable?: (user: null) => void
) {
  onAuthUnavailable?.(null);
  return () => {};
}

export async function googleSignIn(): Promise<{
  user: unknown;
  accessToken: string;
}> {
  throw new Error('ระบบยืนยันตัวตน Google ไม่พร้อมใช้งานในโหมด Apps Script');
}

export function getGoogleAccessToken(): string | null {
  return null;
}

export function invalidateGoogleAccessToken(): void {
  // No-op in Google Apps Script runtime
}

export async function googleSignOut(): Promise<void> {
  // No-op in Google Apps Script runtime
}
