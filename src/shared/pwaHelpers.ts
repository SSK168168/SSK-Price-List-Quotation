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

/**
 * Computes top clearance (in CSS px) for mobile headers in iOS standalone PWAs.
 * - Non-iOS, browser tabs, and iPad/desktop widths (>= 768px): returns 0 (CSS uses default env()).
 * - Reinstalled status-bar-style="default" PWAs (safeAreaTopPx = 0) and non-notched iPhones
 *   (iPhone SE / 8: safeAreaTopPx = 20): returns safeAreaTopPx as-is with zero extra gap.
 * - Already-installed black-translucent Notch/Dynamic Island PWAs (safeAreaTopPx >= 32):
 *   iOS 26+ paints a system progressive blur overlay down to ~74-78pt from the top edge.
 *   Ensuring at least 64px padding (so logo/title text inside the 48px bar sit at ~74-80pt)
 *   removes blur while keeping the gap tight across Notch (40-47pt) and Dynamic Island (59-62pt).
 *   Once reinstalled with status-bar-style="default", safeTop becomes 0 and collapses cleanly.
 */
export function resolveIOSHeaderTopOffsetPx(params: {
  isIOS: boolean;
  isStandalone: boolean;
  safeAreaTopPx: number;
  viewportWidthPx?: number;
}): number {
  if (!params.isIOS || !params.isStandalone) return 0;
  const safeTop = Number.isFinite(params.safeAreaTopPx)
    ? Math.max(0, Math.round(params.safeAreaTopPx))
    : 0;
  if (safeTop < 32) return safeTop;
  if (typeof params.viewportWidthPx === 'number' && params.viewportWidthPx >= 768) {
    return safeTop;
  }
  return Math.max(safeTop, 64);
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
