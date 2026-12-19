import { DEFAULT_GAS_WEB_APP_URL } from '../shared/defaultGasConfig';
import { REMOTE_GAS_URL_STORAGE_KEY } from '../shared/gasRemoteHelpers';
import { normalizeGasExecUrl } from '../shared/pwaHelpers';
import {
  getRemoteGasUrl,
  isGasBackendActive,
  isGasRuntime,
} from './gasBridge';

const EXPRESS_PROBE_SESSION_KEY = 'sskExpressBackendProbeV1';
const EXPRESS_PROBE_TIMEOUT_MS = 900;

let expressAvailable: boolean | null = null;
let probePromise: Promise<boolean> | null = null;

function readCachedExpressProbe(origin: string): boolean | null {
  if (typeof window === 'undefined' || !origin) return null;
  try {
    const raw = window.sessionStorage.getItem(EXPRESS_PROBE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { origin?: string; available?: boolean };
    if (parsed.origin === origin && typeof parsed.available === 'boolean') {
      return parsed.available;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedExpressProbe(origin: string, available: boolean): void {
  if (typeof window === 'undefined' || !origin) return;
  try {
    window.sessionStorage.setItem(
      EXPRESS_PROBE_SESSION_KEY,
      JSON.stringify({ origin, available })
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Returns true ONLY if the user explicitly configured a custom GAS URL
 * that differs from the bundled DEFAULT_GAS_WEB_APP_URL.
 */
export function hasCustomGasOverride(
  storage?: Pick<Storage, 'getItem'> | null,
  defaultGasUrl: string = DEFAULT_GAS_WEB_APP_URL
): boolean {
  const storeObj =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  const normalizedDefault = normalizeGasExecUrl(defaultGasUrl);
  try {
    const rawStored = storeObj?.getItem(REMOTE_GAS_URL_STORAGE_KEY);
    const normalizedStored = normalizeGasExecUrl(rawStored);
    if (normalizedStored && normalizedStored !== normalizedDefault) {
      return true;
    }
  } catch {
    // ignore storage errors
  }
  const activeRemote = getRemoteGasUrl();
  return Boolean(activeRemote && normalizedDefault && activeRemote !== normalizedDefault);
}

export async function probeExpressBackend(
  fetchFn: typeof fetch = fetch,
  originOverride?: string
): Promise<boolean> {
  if (typeof window === 'undefined' && originOverride === undefined) {
    expressAvailable = false;
    return false;
  }
  if (isGasRuntime()) {
    expressAvailable = false;
    return false;
  }
  const origin =
    originOverride ??
    (typeof window !== 'undefined' ? window.location.origin : '');
  if (!origin || origin === 'null' || origin.startsWith('file:')) {
    expressAvailable = false;
    return false;
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null
      ? setTimeout(() => {
          controller.abort();
        }, EXPRESS_PROBE_TIMEOUT_MS)
      : null;

  try {
    const res = await fetchFn('/api/health', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) {
      expressAvailable = false;
      writeCachedExpressProbe(origin, false);
      return false;
    }
    const text = await res.text();
    const parsed = JSON.parse(text.trim()) as {
      status?: string;
      backend?: string;
    };
    const ok = parsed?.status === 'ok' && parsed?.backend === 'express';
    expressAvailable = ok;
    writeCachedExpressProbe(origin, ok);
    return ok;
  } catch {
    expressAvailable = false;
    writeCachedExpressProbe(origin, false);
    return false;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export function waitForExpressBackendProbe(
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  if (isGasRuntime()) {
    expressAvailable = false;
    return Promise.resolve(false);
  }
  if (expressAvailable !== null) {
    return Promise.resolve(expressAvailable);
  }
  if (typeof window !== 'undefined') {
    const cached = readCachedExpressProbe(window.location.origin);
    if (cached !== null) {
      expressAvailable = cached;
      // Still quietly re-verify once in the background without blocking startup
      if (!probePromise) {
        probePromise = probeExpressBackend(fetchFn);
      }
      return Promise.resolve(cached);
    }
  }
  if (!probePromise) {
    probePromise = probeExpressBackend(fetchFn);
  }
  return probePromise;
}

export function markExpressBackendUnavailable(): void {
  expressAvailable = false;
  if (typeof window !== 'undefined') {
    writeCachedExpressProbe(window.location.origin, false);
  }
}

export function resetExpressProbeForTest(): void {
  expressAvailable = null;
  probePromise = null;
}

export function isExpressApiActive(): boolean {
  if (isGasRuntime()) return false;
  if (hasCustomGasOverride()) return false;
  if (expressAvailable === null && typeof window !== 'undefined') {
    const cached = readCachedExpressProbe(window.location.origin);
    if (cached !== null) {
      expressAvailable = cached;
    }
  }
  return expressAvailable === true;
}

export function shouldUseGasTransport(): boolean {
  if (isGasRuntime()) return true;
  if (isExpressApiActive()) return false;
  return isGasBackendActive();
}

export function shouldUseOptimisticBackgroundSave(): boolean {
  return shouldUseGasTransport();
}

// Start probing immediately upon module load in a browser host
if (typeof window !== 'undefined' && !isGasRuntime()) {
  void waitForExpressBackendProbe();
}
