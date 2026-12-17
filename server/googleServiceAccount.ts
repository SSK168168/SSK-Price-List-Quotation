import crypto from 'node:crypto';

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

export interface ServiceAccountPublicStatus {
  configured: boolean;
  clientEmail: string | null;
}

const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function normalizePrivateKey(rawKey: string): string {
  return rawKey.replace(/\\n/g, '\n').trim();
}

export function parseServiceAccountFromEnv(
  env: Record<string, string | undefined> = process.env
): ServiceAccountCredentials | null {
  const rawJson = String(env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    let decoded = rawJson;
    if (!decoded.startsWith('{')) {
      try {
        const b64 = Buffer.from(rawJson, 'base64').toString('utf8').trim();
        if (b64.startsWith('{')) {
          decoded = b64;
        }
      } catch {
        // ignore invalid base64
      }
    }
    try {
      const parsed = JSON.parse(decoded) as {
        client_email?: unknown;
        private_key?: unknown;
        token_uri?: unknown;
      };
      const clientEmail = String(parsed.client_email || '').trim();
      const privateKey = normalizePrivateKey(String(parsed.private_key || ''));
      const tokenUri = String(parsed.token_uri || DEFAULT_TOKEN_URI).trim() || DEFAULT_TOKEN_URI;
      if (clientEmail && privateKey.includes('BEGIN') && privateKey.includes('PRIVATE KEY')) {
        return { clientEmail, privateKey, tokenUri };
      }
    } catch {
      return null;
    }
  }

  const email = String(env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
  const key = normalizePrivateKey(String(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || ''));
  if (email && key.includes('BEGIN') && key.includes('PRIVATE KEY')) {
    return {
      clientEmail: email,
      privateKey: key,
      tokenUri: String(env.GOOGLE_SERVICE_ACCOUNT_TOKEN_URI || DEFAULT_TOKEN_URI).trim() || DEFAULT_TOKEN_URI,
    };
  }

  return null;
}

export function buildServiceAccountJwtAssertion(params: {
  clientEmail: string;
  privateKey: string;
  scope?: string;
  tokenUri?: string;
  nowSec?: number;
}): string {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const audience = params.tokenUri || DEFAULT_TOKEN_URI;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: params.clientEmail,
      scope: params.scope || SHEETS_SCOPE,
      aud: audience,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(params.privateKey);
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

export class ServiceAccountTokenProvider {
  private creds: ServiceAccountCredentials | null;
  private cachedToken: string | null = null;
  private expiresAtMs = 0;
  private inflightPromise: Promise<string | null> | null = null;
  private fetchImpl: typeof fetch;

  constructor(
    creds: ServiceAccountCredentials | null = parseServiceAccountFromEnv(),
    fetchImpl: typeof fetch = fetch
  ) {
    this.creds = creds;
    this.fetchImpl = fetchImpl;
  }

  public getPublicStatus(): ServiceAccountPublicStatus {
    return {
      configured: Boolean(this.creds),
      clientEmail: this.creds?.clientEmail || null,
    };
  }

  public invalidate(): void {
    this.cachedToken = null;
    this.expiresAtMs = 0;
  }

  public async getAccessToken(): Promise<string | null> {
    if (!this.creds) return null;
    const now = Date.now();
    if (this.cachedToken && now < this.expiresAtMs - 60_000) {
      return this.cachedToken;
    }
    if (this.inflightPromise) {
      return this.inflightPromise;
    }

    this.inflightPromise = this.refreshAccessToken(this.creds).finally(() => {
      this.inflightPromise = null;
    });
    return this.inflightPromise;
  }

  private async refreshAccessToken(creds: ServiceAccountCredentials): Promise<string> {
    const assertion = buildServiceAccountJwtAssertion({
      clientEmail: creds.clientEmail,
      privateKey: creds.privateKey,
      tokenUri: creds.tokenUri,
    });

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    const res = await this.fetchImpl(creds.tokenUri, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const text = await res.text();
    let parsed: { access_token?: string; expires_in?: number; error_description?: string; error?: string } = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (!res.ok || !parsed.access_token) {
      const reason = parsed.error_description || parsed.error || `HTTP ${res.status}`;
      throw new Error(`Service Account authentication failed (${reason})`);
    }

    const expiresInSec = Number(parsed.expires_in) || 3600;
    this.cachedToken = parsed.access_token;
    this.expiresAtMs = Date.now() + expiresInSec * 1000;
    return this.cachedToken;
  }
}

export function sanitizeSheetsErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Google Sheets sync error');
  // Never echo private key material or bearer tokens in stored/displayed errors
  return raw
    .replace(/-----BEGIN[\s\S]*?END[^-]*-----/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}
