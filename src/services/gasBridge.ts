import { DEFAULT_GAS_WEB_APP_URL } from '../shared/defaultGasConfig';
import {
  extractGasExecUrlFromSearch,
  REMOTE_GAS_URL_STORAGE_KEY,
} from '../shared/gasRemoteHelpers';
import { normalizeGasExecUrl } from '../shared/pwaHelpers';

export interface GasApiRunner {
  withSuccessHandler: (cb: (result: unknown) => void) => GasApiRunner;
  withFailureHandler: (cb: (err: unknown) => void) => GasApiRunner;
  gasApiDispatch?: (request: GasRpcRequest) => void;
}

export interface GasRpcRequest {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  username: string;
  sessionToken?: string;
  clientId?: string;
}

export interface GasBridgeErrorPayload {
  message: string;
  status: number;
  needsGoogleAuth?: boolean;
  conflict?: boolean;
  nextQuoteNumber?: string;
}

interface GlobalWithGas {
  google?: {
    script?: {
      run?: GasApiRunner;
    };
  };
}

export function isGasRuntime(globalObj: unknown = typeof window !== 'undefined' ? window : undefined): boolean {
  const g = globalObj as GlobalWithGas | undefined;
  return Boolean(g?.google?.script?.run);
}

export function getDefaultEnvGasUrl(): string | null {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    const fromEnv =
      typeof metaEnv?.VITE_GAS_WEB_APP_URL === 'string'
        ? metaEnv.VITE_GAS_WEB_APP_URL
        : '';
    return normalizeGasExecUrl(fromEnv || DEFAULT_GAS_WEB_APP_URL);
  } catch {
    return normalizeGasExecUrl(DEFAULT_GAS_WEB_APP_URL);
  }
}

export function syncRemoteGasUrlFromWindowSearch(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromQuery = extractGasExecUrlFromSearch(window.location.search);
    if (!fromQuery) return null;
    window.localStorage.setItem(REMOTE_GAS_URL_STORAGE_KEY, fromQuery);
    const cleaned = new URL(window.location.href);
    cleaned.searchParams.delete('gas');
    cleaned.searchParams.delete('gasUrl');
    cleaned.searchParams.delete('webapp');
    window.history.replaceState({}, '', cleaned.toString());
    return fromQuery;
  } catch {
    return null;
  }
}

export function getRemoteGasUrl(): string | null {
  if (typeof window === 'undefined') {
    return getDefaultEnvGasUrl();
  }
  const fromSearch = syncRemoteGasUrlFromWindowSearch();
  if (fromSearch) return fromSearch;
  try {
    const stored = normalizeGasExecUrl(
      window.localStorage.getItem(REMOTE_GAS_URL_STORAGE_KEY)
    );
    if (stored) return stored;
  } catch {
    // ignore storage errors
  }
  const fromDefault = getDefaultEnvGasUrl();
  if (fromDefault) return fromDefault;
  return null;
}

export function setRemoteGasUrl(rawUrl: string | null): string | null {
  const normalized = normalizeGasExecUrl(rawUrl);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(REMOTE_GAS_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(REMOTE_GAS_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return normalized;
}

export function isGasBackendActive(
  globalObj: unknown = typeof window !== 'undefined' ? window : undefined
): boolean {
  return isGasRuntime(globalObj) || Boolean(getRemoteGasUrl());
}

export function parseGasRequestBody(rawBody?: BodyInit | null): Record<string, unknown> | null {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function extractGasBridgeResult<T>(rawResult: unknown):
  | { ok: true; data: T }
  | { ok: false; error: GasBridgeErrorPayload } {
  const res =
    typeof rawResult === 'string'
      ? (JSON.parse(rawResult) as Record<string, unknown>)
      : (rawResult as Record<string, unknown> | null);

  if (!res || typeof res !== 'object') {
    return {
      ok: false,
      error: {
        message: 'ไม่ได้รับการตอบกลับจาก Google Apps Script',
        status: 500,
      },
    };
  }

  const statusCode = typeof res.status === 'number' ? res.status : 200;
  if (res.success === false || statusCode >= 400) {
    return {
      ok: false,
      error: {
        message:
          typeof res.message === 'string' && res.message
            ? res.message
            : 'เกิดข้อผิดพลาดจาก Google Apps Script',
        status: statusCode >= 400 ? statusCode : 400,
        needsGoogleAuth: Boolean(res.needsGoogleAuth),
        conflict: Boolean(res.conflict),
        nextQuoteNumber:
          typeof res.nextQuoteNumber === 'string' ? res.nextQuoteNumber : undefined,
      },
    };
  }

  return { ok: true, data: res as T };
}

export function invokeGasDispatch(
  request: GasRpcRequest,
  globalObj: unknown = typeof window !== 'undefined' ? window : undefined
): Promise<unknown> {
  const g = globalObj as GlobalWithGas | undefined;
  const run = g?.google?.script?.run;
  if (!run) {
    return Promise.reject(new Error('Google Apps Script runtime is not available'));
  }

  return new Promise((resolve, reject) => {
    const runner = run
      .withSuccessHandler((res) => resolve(res))
      .withFailureHandler((err) => {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === 'object' && err && 'message' in err
              ? String((err as { message?: unknown }).message)
              : String(err || 'เกิดข้อผิดพลาดในการเรียก Google Apps Script');
        reject(new Error(msg));
      });

    if (typeof runner.gasApiDispatch !== 'function') {
      reject(new Error('ไม่พบฟังก์ชัน gasApiDispatch ใน Google Apps Script (Code.gs)'));
      return;
    }

    runner.gasApiDispatch(request);
  });
}

export async function invokeRemoteGasDispatch(
  gasExecUrl: string,
  request: GasRpcRequest,
  fetchFn: typeof fetch = fetch
): Promise<unknown> {
  const normalizedUrl = normalizeGasExecUrl(gasExecUrl);
  if (!normalizedUrl) {
    throw new Error('การตั้งค่าเชื่อมต่อ Google Apps Script ไม่ถูกต้อง');
  }

  let response: Response;
  try {
    response = await fetchFn(normalizedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(request),
      redirect: 'follow',
    });
  } catch (netErr) {
    const detail = netErr instanceof Error ? netErr.message : String(netErr);
    throw new Error(
      `ไม่สามารถเชื่อมต่อเครือข่ายไปยัง Google Apps Script ได้ (${detail}): กรุณาตรวจสอบอินเทอร์เน็ตและการเชื่อมต่อ`
    );
  }

  const text = await response.text();
  const trimmed = text.trim();
  if (
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html')
  ) {
    throw new Error(
      'Google Apps Script ส่งหน้าเว็บล็อกอินหรือหน้าข้อผิดพลาด (HTML) กลับมา แสดงว่ายังไม่ได้ตั้งค่าสิทธิ์ Deploy เป็น "ทุกคน" (Anyone) หรือลิงก์ไม่ถูกต้อง'
    );
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw new Error(
      'ไม่สามารถประมวลผลข้อมูลจาก Google Apps Script ได้ กรุณาตรวจสอบว่า Deploy เว็บแอปเป็นเวอร์ชันล่าสุดและตั้งสิทธิ์การเข้าถึงเป็น "ทุกคน" (Anyone)'
    );
  }
}

export async function testRemoteGasConnection(
  gasExecUrl: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const res = await invokeRemoteGasDispatch(
    gasExecUrl,
    {
      method: 'GET',
      path: '/api/health',
      body: null,
      username: '',
    },
    fetchFn
  );
  const parsed = extractGasBridgeResult<{ success?: boolean; mode?: string }>(res);
  return parsed.ok && parsed.data.success !== false;
}
