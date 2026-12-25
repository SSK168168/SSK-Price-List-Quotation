import type { QuotationRecord } from './types.ts';

export type InstallMode =
  | 'installed'
  | 'native'
  | 'ios'
  | 'gas-guide'
  | 'browser-guide';

export function isStandaloneDisplayMode(
  matchMediaStandalone: boolean,
  navigatorStandalone?: boolean
): boolean {
  return Boolean(matchMediaStandalone || navigatorStandalone === true);
}

export function detectIOSDevice(
  userAgent: string,
  maxTouchPoints = 0,
  platform = ''
): boolean {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  if (String(platform || '').toLowerCase() === 'macintel' && maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function resolveInstallMode(params: {
  isInstalled: boolean;
  hasDeferredPrompt: boolean;
  isIOS: boolean;
  isGas: boolean;
}): InstallMode {
  if (params.isInstalled) return 'installed';
  if (params.hasDeferredPrompt) return 'native';
  if (params.isIOS) return 'ios';
  if (params.isGas) return 'gas-guide';
  return 'browser-guide';
}

export function normalizeGasExecUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'script.google.com') return null;
    parsed.hash = '';
    parsed.search = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

export function upsertQuotationList(
  currentList: QuotationRecord[],
  saved: QuotationRecord
): QuotationRecord[] {
  const idx = currentList.findIndex((q) => q.quoteNumber === saved.quoteNumber);
  if (idx === -1) {
    return [saved, ...currentList];
  }
  const next = [...currentList];
  next[idx] = saved;
  return next;
}
