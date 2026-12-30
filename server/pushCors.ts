import type express from 'express';

const ALLOWED_DEPLOY_HOST_SUFFIXES = [
  '.github.io',
  '.vercel.app',
  '.pages.dev',
  '.netlify.app',
  '.run.app',
  '.onrender.com',
];

function getConfiguredAllowedOrigins(): {
  origins: Set<string>;
  hasExplicitList: boolean;
} {
  const out = new Set<string>();
  const rawList = String(process.env.ALLOWED_ORIGINS || '').trim();
  let hasExplicitList = false;
  if (rawList) {
    for (const item of rawList.split(',')) {
      const clean = item.trim().replace(/\/+$/, '');
      if (clean) {
        out.add(clean);
        hasExplicitList = true;
      }
    }
  }
  const appUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl) {
    try {
      out.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  return { origins: out, hasExplicitList };
}

export function isAllowedPushOrigin(
  origin: unknown,
  options?: { requestHost?: string | null }
): origin is string {
  if (typeof origin !== 'string') return false;
  const trimmed = origin.trim();
  if (!trimmed || trimmed === 'null' || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin !== trimmed) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;

    if (parsed.protocol === 'http:') {
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    }
    if (parsed.protocol !== 'https:') {
      return false;
    }

    const { origins: configured, hasExplicitList } = getConfiguredAllowedOrigins();
    if (configured.has(parsed.origin)) return true;

    const reqHost = String(options?.requestHost || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) return true;

    if (hasExplicitList) {
      return false;
    }

    return ALLOWED_DEPLOY_HOST_SUFFIXES.some(
      (suffix) => host.endsWith(suffix) && host.length > suffix.length
    );
  } catch {
    return false;
  }
}

export interface PushCorsRequestLike {
  header: (name: string) => string | string[] | undefined;
}

export interface PushCorsResponseLike {
  getHeader: (name: string) => number | string | string[] | undefined;
  setHeader: (name: string, value: string) => unknown;
}

export function applyPushCorsHeaders(
  req: PushCorsRequestLike,
  res: PushCorsResponseLike
): boolean {
  const rawOrigin = req.header('origin');
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const rawFwdHost = req.header('x-forwarded-host');
  const rawHost = req.header('host');
  const requestHost =
    (Array.isArray(rawFwdHost) ? rawFwdHost[0] : rawFwdHost) ||
    (Array.isArray(rawHost) ? rawHost[0] : rawHost) ||
    '';
  if (!isAllowedPushOrigin(origin, { requestHost })) {
    return false;
  }
  const existingVary = String(res.getHeader('Vary') || '').trim();
  const nextVary = existingVary
    ? existingVary.toLowerCase().includes('origin')
      ? existingVary
      : `${existingVary}, Origin`
    : 'Origin';
  res.setHeader('Vary', nextVary);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-username, x-session-token');
  res.setHeader('Access-Control-Expose-Headers', 'x-renewed-session-token');
  res.setHeader('Access-Control-Max-Age', '86400');
  return true;
}

export function pushCorsMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  applyPushCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}
