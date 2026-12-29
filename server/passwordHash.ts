import crypto from 'node:crypto';

export const PASSWORD_HASH_PREFIX = '$ssk-pbkdf2$';
export const PASSWORD_PBKDF2_ITERATIONS = 10_000;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_DK_BYTES = 32;

export function isPasswordHash(stored: unknown): boolean {
  return typeof stored === 'string' && stored.trim().startsWith(PASSWORD_HASH_PREFIX);
}

export function hashPassword(plaintext: string): string {
  const pwd = String(plaintext ?? '').trim();
  if (!pwd) return '';
  const salt = crypto.randomBytes(PASSWORD_SALT_BYTES);
  const derived = crypto.pbkdf2Sync(
    pwd,
    salt,
    PASSWORD_PBKDF2_ITERATIONS,
    PASSWORD_DK_BYTES,
    'sha256'
  );
  return `${PASSWORD_HASH_PREFIX}${PASSWORD_PBKDF2_ITERATIONS}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function verifyPassword(plaintext: string, stored: unknown): boolean {
  const pwd = String(plaintext ?? '').trim();
  const rawStored = typeof stored === 'string' ? stored.trim() : '';
  if (!pwd || !rawStored) return false;

  if (!isPasswordHash(rawStored)) {
    return crypto.timingSafeEqual(sha256Digest(pwd), sha256Digest(rawStored));
  }

  const parts = rawStored.split('$');
  if (parts.length !== 5 || parts[1] !== 'ssk-pbkdf2') return false;

  const iterations = Number(parts[2]);
  const saltHex = parts[3];
  const hashHex = parts[4];
  if (
    !Number.isInteger(iterations) ||
    iterations < 1000 ||
    iterations > 1_000_000 ||
    !/^[0-9a-f]+$/i.test(saltHex) ||
    !/^[0-9a-f]+$/i.test(hashHex) ||
    saltHex.length % 2 !== 0 ||
    hashHex.length % 2 !== 0
  ) {
    return false;
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  if (salt.length < 8 || expected.length === 0) return false;

  const actual = crypto.pbkdf2Sync(pwd, salt, iterations, expected.length, 'sha256');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
