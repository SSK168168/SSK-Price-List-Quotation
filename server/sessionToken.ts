import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeRoleName } from '../src/shared/quotationMath.ts';
import type { UserRole } from '../src/shared/types.ts';

export const SESSION_TOKEN_HEADER = 'x-session-token';
export const RENEWED_SESSION_TOKEN_HEADER = 'x-renewed-session-token';
export const SESSION_TOKEN_PREFIX = 'ssk1';
export const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const SESSION_RENEW_AFTER_MS = 60 * 60 * 1000;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SESSION_SECRET_PATH = path.join(DATA_DIR, '.session-secret');

let cachedRuntimeSecret: string | null = null;

function encodeBase64Url(input: Buffer | string): string {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function decodeBase64Url(input: string): Buffer | null {
  const clean = String(input || '').trim();
  if (!clean || !/^[A-Za-z0-9\-_]+$/.test(clean)) return null;
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = `${clean.replace(/-/g, '+').replace(/_/g, '/')}${'='.repeat(padLen)}`;
  try {
    return Buffer.from(padded, 'base64');
  } catch {
    return null;
  }
}

export function resolveSessionSecret(overrideSecret?: string): string {
  if (typeof overrideSecret === 'string' && overrideSecret.trim().length >= 16) {
    return overrideSecret.trim();
  }
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return envSecret;
  }
  if (cachedRuntimeSecret) {
    return cachedRuntimeSecret;
  }
  try {
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const existing = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) {
        cachedRuntimeSecret = existing;
        return existing;
      }
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, generated, {
      encoding: 'utf8',
      mode: 0o600,
    });
    cachedRuntimeSecret = generated;
    return generated;
  } catch {
    cachedRuntimeSecret = crypto.randomBytes(32).toString('hex');
    return cachedRuntimeSecret;
  }
}

export type SessionTokenIssuer = 'ssk-express' | 'ssk-gas';

export interface SessionTokenPayload {
  sub: string;
  role: UserRole;
  ver?: number;
  iat: number;
  exp: number;
  iss: SessionTokenIssuer;
}

export interface SignedSessionResult {
  token: string;
  expiresAt: string;
  payload: SessionTokenPayload;
}

export type VerifySessionResult =
  | {
      valid: true;
      username: string;
      role: UserRole;
      issuer: SessionTokenIssuer;
      tokenVersion?: number;
      iat: number;
      exp: number;
    }
  | {
      valid: false;
      reason: 'missing' | 'malformed' | 'signature' | 'expired' | 'invalid-claims';
    };

export function signSessionToken(params: {
  username: string;
  role: UserRole;
  tokenVersion?: number;
  ttlMs?: number;
  nowMs?: number;
  secret?: string;
}): SignedSessionResult {
  const username = String(params.username || '').trim();
  if (!username) {
    throw new Error('Cannot sign session token without username');
  }
  const nowMs =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs)
      ? params.nowMs
      : Date.now();
  const ttlMs =
    typeof params.ttlMs === 'number' && Number.isFinite(params.ttlMs) && params.ttlMs > 0
      ? params.ttlMs
      : DEFAULT_SESSION_TTL_MS;
  const ver =
    typeof params.tokenVersion === 'number' && Number.isFinite(params.tokenVersion)
      ? Math.max(1, Math.floor(params.tokenVersion))
      : 1;

  const payload: SessionTokenPayload = {
    sub: username,
    role: normalizeRoleName(params.role),
    ver,
    iat: nowMs,
    exp: nowMs + ttlMs,
    iss: 'ssk-express',
  };

  const payloadSegment = encodeBase64Url(JSON.stringify(payload));
  const signingInput = `${SESSION_TOKEN_PREFIX}.${payloadSegment}`;
  const hmac = crypto
    .createHmac('sha256', resolveSessionSecret(params.secret))
    .update(signingInput)
    .digest();
  const sigSegment = encodeBase64Url(hmac);

  return {
    token: `${signingInput}.${sigSegment}`,
    expiresAt: new Date(payload.exp).toISOString(),
    payload,
  };
}

export function verifySessionToken(
  rawToken: unknown,
  options: {
    nowMs?: number;
    secret?: string;
    allowedIssuers?: ReadonlyArray<SessionTokenIssuer>;
  } = {}
): VerifySessionResult {
  if (typeof rawToken !== 'string') {
    return { valid: false, reason: 'missing' };
  }
  const token = rawToken.trim();
  if (!token) {
    return { valid: false, reason: 'missing' };
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== SESSION_TOKEN_PREFIX || !parts[1] || !parts[2]) {
    return { valid: false, reason: 'malformed' };
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  const providedSig = decodeBase64Url(parts[2]);
  if (!providedSig) {
    return { valid: false, reason: 'malformed' };
  }

  const expectedSig = crypto
    .createHmac('sha256', resolveSessionSecret(options.secret))
    .update(signingInput)
    .digest();

  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { valid: false, reason: 'signature' };
  }

  const payloadBuf = decodeBase64Url(parts[1]);
  if (!payloadBuf) {
    return { valid: false, reason: 'malformed' };
  }

  let parsed: Partial<SessionTokenPayload>;
  try {
    parsed = JSON.parse(payloadBuf.toString('utf8')) as Partial<SessionTokenPayload>;
  } catch {
    return { valid: false, reason: 'malformed' };
  }

  const username = typeof parsed.sub === 'string' ? parsed.sub.trim() : '';
  const allowedIssuers: ReadonlyArray<SessionTokenIssuer> =
    options.allowedIssuers && options.allowedIssuers.length > 0
      ? options.allowedIssuers
      : ['ssk-express'];
  const issuer = parsed.iss;
  if (
    !username ||
    (issuer !== 'ssk-express' && issuer !== 'ssk-gas') ||
    !allowedIssuers.includes(issuer) ||
    typeof parsed.iat !== 'number' ||
    !Number.isFinite(parsed.iat) ||
    typeof parsed.exp !== 'number' ||
    !Number.isFinite(parsed.exp)
  ) {
    return { valid: false, reason: 'invalid-claims' };
  }

  const nowMs =
    typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? options.nowMs
      : Date.now();
  if (nowMs >= parsed.exp) {
    return { valid: false, reason: 'expired' };
  }

  return {
    valid: true,
    username,
    role: normalizeRoleName(parsed.role),
    issuer,
    ...(typeof parsed.ver === 'number' && Number.isFinite(parsed.ver)
      ? { tokenVersion: Math.max(1, Math.floor(parsed.ver)) }
      : {}),
    iat: parsed.iat,
    exp: parsed.exp,
  };
}

export function shouldRenewSessionToken(
  iatMs: unknown,
  nowMs = Date.now(),
  renewAfterMs = SESSION_RENEW_AFTER_MS
): boolean {
  if (typeof iatMs !== 'number' || !Number.isFinite(iatMs)) return false;
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return false;
  if (typeof renewAfterMs !== 'number' || !Number.isFinite(renewAfterMs) || renewAfterMs <= 0) {
    return false;
  }
  return nowMs - iatMs >= renewAfterMs;
}

const MAX_REVOKED_TOKENS = 5000;
const revokedSessionTokenHashes = new Map<string, number>();

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

function pruneRevokedSessionTokens(nowMs = Date.now()): void {
  for (const [hash, expMs] of revokedSessionTokenHashes.entries()) {
    if (nowMs >= expMs) {
      revokedSessionTokenHashes.delete(hash);
    }
  }
  while (revokedSessionTokenHashes.size > MAX_REVOKED_TOKENS) {
    const oldestKey = revokedSessionTokenHashes.keys().next().value;
    if (typeof oldestKey !== 'string') break;
    revokedSessionTokenHashes.delete(oldestKey);
  }
}

export function revokeSessionToken(rawToken: unknown, expMs?: number, nowMs = Date.now()): boolean {
  if (typeof rawToken !== 'string') return false;
  const clean = rawToken.trim();
  if (!clean) return false;
  const expiresAt =
    typeof expMs === 'number' && Number.isFinite(expMs) && expMs > nowMs
      ? expMs
      : nowMs + DEFAULT_SESSION_TTL_MS;
  pruneRevokedSessionTokens(nowMs);
  revokedSessionTokenHashes.set(hashSessionToken(clean), expiresAt);
  return true;
}

export function isSessionTokenRevoked(rawToken: unknown, nowMs = Date.now()): boolean {
  if (typeof rawToken !== 'string') return false;
  const clean = rawToken.trim();
  if (!clean) return false;
  const hash = hashSessionToken(clean);
  const expMs = revokedSessionTokenHashes.get(hash);
  if (typeof expMs !== 'number') return false;
  if (nowMs >= expMs) {
    revokedSessionTokenHashes.delete(hash);
    return false;
  }
  return true;
}

