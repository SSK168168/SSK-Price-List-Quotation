import type express from 'express';

export function isAllowedPushOrigin(origin: unknown): origin is string {
  if (typeof origin !== 'string') return false;
  const trimmed = origin.trim();
  if (!trimmed || trimmed === 'null' || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin !== trimmed) return false;
    if (parsed.protocol === 'https:') {
      return Boolean(parsed.hostname);
    }
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    }
    return false;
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
  if (!isAllowedPushOrigin(origin)) {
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
