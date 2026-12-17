import { normalizeGasExecUrl } from './pwaHelpers.ts';

export const REMOTE_GAS_URL_STORAGE_KEY = 'ssk_remote_gas_url';

const STATIC_HOST_SUFFIXES = [
  '.github.io',
  '.pages.dev',
  '.netlify.app',
  '.vercel.app',
  '.web.app',
  '.firebaseapp.com',
];

export function normalizeBasePath(rawBase?: string | null): string {
  const trimmed = String(rawBase ?? '').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function resolvePublicAssetUrl(
  assetPath: string,
  baseUrl = '/'
): string {
  const raw = String(assetPath ?? '').trim();
  if (!raw) return raw;
  if (/^(?:data:|blob:|https?:\/\/)/i.test(raw)) {
    return raw;
  }
  const normalizedBase = normalizeBasePath(baseUrl);
  if (normalizedBase === '/') {
    return raw.startsWith('/') ? raw : `/${raw}`;
  }
  const withoutLeading = raw.replace(/^\/+/, '');
  return `${normalizedBase}${withoutLeading}`;
}

export function isLikelyStaticHost(hostname?: string | null): boolean {
  const host = String(hostname ?? '').trim().toLowerCase();
  if (!host) return false;
  return STATIC_HOST_SUFFIXES.some(
    (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
  );
}

export function extractGasExecUrlFromSearch(search?: string | null): string | null {
  const raw = String(search ?? '').trim();
  if (!raw) return null;
  try {
    const params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
    const candidate = params.get('gas') || params.get('gasUrl') || params.get('webapp');
    return normalizeGasExecUrl(candidate);
  } catch {
    return null;
  }
}

export function computeGitHubPagesAppUrl(
  origin?: string | null,
  baseUrl?: string | null
): string | null {
  const cleanOrigin = String(origin ?? '').trim().replace(/\/+$/, '');
  if (!cleanOrigin) return null;
  const cleanBase = normalizeBasePath(baseUrl);
  return `${cleanOrigin}${cleanBase}`;
}

export function buildGitHubAppUrlWithGas(
  appBaseUrl?: string | null,
  gasExecUrl?: string | null
): string | null {
  const cleanGas = normalizeGasExecUrl(gasExecUrl);
  if (!cleanGas) return null;
  const rawBase = String(appBaseUrl ?? '').trim();
  if (!rawBase) return null;
  try {
    const u = new URL(rawBase);
    u.searchParams.set('gas', cleanGas);
    return u.toString();
  } catch {
    return null;
  }
}
