import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRET_FILE_PATH = path.join(DATA_DIR, 'gas-push-secret.json');

interface PersistedGasPushSecret {
  secret: string;
  createdAt: string;
}

export function resolveGasPushSecret(options?: {
  envSecret?: string;
  filePath?: string;
}): string {
  const envValue = String(
    options?.envSecret !== undefined ? options.envSecret : process.env.GAS_PUSH_SECRET || ''
  ).trim();
  if (envValue) {
    return envValue;
  }

  const targetPath = options?.filePath || SECRET_FILE_PATH;
  try {
    if (fs.existsSync(targetPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(targetPath, 'utf8')
      ) as Partial<PersistedGasPushSecret>;
      const stored = typeof parsed.secret === 'string' ? parsed.secret.trim() : '';
      if (stored.length >= 16) {
        return stored;
      }
    }
  } catch {
    // Regenerate cleanly if unreadable
  }

  const generated = crypto.randomBytes(32).toString('hex');
  try {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: PersistedGasPushSecret = {
      secret: generated,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(targetPath, JSON.stringify(payload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Keep generated secret in memory for this process if disk write fails
  }
  return generated;
}

const MIRROR_SECRET_FILE_PATH = path.join(DATA_DIR, 'gas-mirror-secret.json');

export function resolveGasMirrorSecret(options?: {
  envSecret?: string;
  filePath?: string;
}): string {
  const envValue = String(
    options?.envSecret !== undefined ? options.envSecret : process.env.GAS_MIRROR_SECRET || ''
  ).trim();
  if (envValue) {
    return envValue;
  }

  const targetPath = options?.filePath || MIRROR_SECRET_FILE_PATH;
  try {
    if (fs.existsSync(targetPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(targetPath, 'utf8')
      ) as Partial<PersistedGasPushSecret>;
      const stored = typeof parsed.secret === 'string' ? parsed.secret.trim() : '';
      if (stored.length >= 16) {
        return stored;
      }
    }
  } catch {
    // Regenerate cleanly if unreadable
  }

  const generated = crypto.randomBytes(32).toString('hex');
  try {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: PersistedGasPushSecret = {
      secret: generated,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(targetPath, JSON.stringify(payload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Keep generated secret in memory for this process if disk write fails
  }
  return generated;
}

export function verifyGasWebhookSecret(provided: string, expected: string): boolean {
  const cleanProvided = String(provided || '').trim();
  const cleanExpected = String(expected || '').trim();
  if (!cleanProvided || !cleanExpected) return false;
  const expectedBuf = Buffer.from(cleanExpected, 'utf8');
  const providedBuf = Buffer.from(cleanProvided, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
