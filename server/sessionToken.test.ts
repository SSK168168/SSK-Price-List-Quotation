import assert from 'node:assert/strict';
import test from 'node:test';
import { signSessionToken, verifySessionToken } from './sessionToken.ts';

const TEST_SECRET = 'ssk-unit-test-session-secret-0123456789abcdef';

test('signSessionToken and verifySessionToken accept valid non-expired token', () => {
  const issued = signSessionToken({
    username: 'saleA',
    role: 'Sale',
    ttlMs: 60_000,
    nowMs: 1_700_000_000_000,
    secret: TEST_SECRET,
  });

  const verified = verifySessionToken(issued.token, {
    nowMs: 1_700_000_030_000,
    secret: TEST_SECRET,
  });

  assert.equal(verified.valid, true);
  if (verified.valid) {
    assert.equal(verified.username, 'saleA');
    assert.equal(verified.role, 'Sale');
  }
});

test('verifySessionToken rejects expired, tampered, wrong-secret, or bare-username tokens', () => {
  const issued = signSessionToken({
    username: 'saleA',
    role: 'Sale',
    ttlMs: 60_000,
    nowMs: 1_700_000_000_000,
    secret: TEST_SECRET,
  });

  // Expired
  const expired = verifySessionToken(issued.token, {
    nowMs: 1_700_000_060_000,
    secret: TEST_SECRET,
  });
  assert.equal(expired.valid, false);
  if (!expired.valid) assert.equal(expired.reason, 'expired');

  // Tampered payload
  const parts = issued.token.split('.');
  const spoofedPayload = Buffer.from(
    JSON.stringify({
      sub: 'admin',
      role: 'Super Admin',
      iat: 1_700_000_000_000,
      exp: 1_700_000_060_000,
      iss: 'ssk-express',
    }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const tampered = verifySessionToken(`${parts[0]}.${spoofedPayload}.${parts[2]}`, {
    nowMs: 1_700_000_010_000,
    secret: TEST_SECRET,
  });
  assert.equal(tampered.valid, false);
  if (!tampered.valid) assert.equal(tampered.reason, 'signature');

  // Wrong secret
  const wrongSecret = verifySessionToken(issued.token, {
    nowMs: 1_700_000_010_000,
    secret: 'different-secret-0123456789abcdef',
  });
  assert.equal(wrongSecret.valid, false);

  // Raw username spoof
  const bareUsername = verifySessionToken('admin', {
    nowMs: 1_700_000_010_000,
    secret: TEST_SECRET,
  });
  assert.equal(bareUsername.valid, false);
});

test('signSessionToken and verifySessionToken preserve tokenVersion claim', () => {
  const issued = signSessionToken({
    username: 'admin',
    role: 'Super Admin',
    tokenVersion: 4,
    ttlMs: 60_000,
    nowMs: 1_700_000_000_000,
    secret: TEST_SECRET,
  });
  const verified = verifySessionToken(issued.token, {
    nowMs: 1_700_000_010_000,
    secret: TEST_SECRET,
  });
  assert.equal(verified.valid, true);
  if (verified.valid) {
    assert.equal(verified.tokenVersion, 4);
  }
});

test('DEFAULT_SESSION_TTL_MS is 1 day: 23h token is valid, 25h token is expired, and renewal triggers after 1 hour', async () => {
  const {
    DEFAULT_SESSION_TTL_MS,
    SESSION_RENEW_AFTER_MS,
    shouldRenewSessionToken,
  } = await import('./sessionToken.ts');

  const ONE_HOUR = 60 * 60 * 1000;
  assert.equal(DEFAULT_SESSION_TTL_MS, 24 * ONE_HOUR);
  assert.equal(SESSION_RENEW_AFTER_MS, ONE_HOUR);

  const issuedAt = 1_700_000_000_000;
  const issued = signSessionToken({
    username: 'saleA',
    role: 'Sale',
    nowMs: issuedAt,
    secret: TEST_SECRET,
  });

  // 23 hours old -> still valid and eligible for renewal
  const at23h = verifySessionToken(issued.token, {
    nowMs: issuedAt + 23 * ONE_HOUR,
    secret: TEST_SECRET,
  });
  assert.equal(at23h.valid, true);
  if (at23h.valid) {
    assert.equal(shouldRenewSessionToken(at23h.iat, issuedAt + 23 * ONE_HOUR), true);
  }

  // 25 hours old -> expired
  const at25h = verifySessionToken(issued.token, {
    nowMs: issuedAt + 25 * ONE_HOUR,
    secret: TEST_SECRET,
  });
  assert.equal(at25h.valid, false);
  if (!at25h.valid) {
    assert.equal(at25h.reason, 'expired');
  }

  // Renewal threshold checks
  assert.equal(shouldRenewSessionToken(issuedAt, issuedAt + 59 * 60 * 1000), false);
  assert.equal(shouldRenewSessionToken(issuedAt, issuedAt + ONE_HOUR), true);
  assert.equal(shouldRenewSessionToken(undefined, issuedAt + 2 * ONE_HOUR), false);
});

