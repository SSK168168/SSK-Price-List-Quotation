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

test('verifySessionToken rejects ssk-gas issuer by default and accepts it when explicitly allowed (including Thai UTF-8 username)', async () => {
  const crypto = await import('node:crypto');
  const toB64Url = (buf: Buffer) =>
    buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

  const signLikeGas = (payload: Record<string, unknown>, secret: string) => {
    const seg = toB64Url(Buffer.from(JSON.stringify(payload), 'utf8'));
    const signingInput = `ssk1.${seg}`;
    const sig = toB64Url(crypto.createHmac('sha256', secret).update(signingInput).digest());
    return `${signingInput}.${sig}`;
  };

  const now = 1_700_000_000_000;
  const gasToken = signLikeGas(
    {
      sub: 'System',
      role: 'Super Admin',
      ver: 2,
      iat: now,
      exp: now + 86_400_000,
      iss: 'ssk-gas',
    },
    TEST_SECRET
  );

  // Default behavior stays strict (ssk-express only)
  const defaultCheck = verifySessionToken(gasToken, {
    nowMs: now + 5_000,
    secret: TEST_SECRET,
  });
  assert.equal(defaultCheck.valid, false);
  if (!defaultCheck.valid) assert.equal(defaultCheck.reason, 'invalid-claims');

  // Explicit push allowlist accepts valid GAS token
  const allowedCheck = verifySessionToken(gasToken, {
    nowMs: now + 5_000,
    secret: TEST_SECRET,
    allowedIssuers: ['ssk-express', 'ssk-gas'],
  });
  assert.equal(allowedCheck.valid, true);
  if (allowedCheck.valid) {
    assert.equal(allowedCheck.username, 'System');
    assert.equal(allowedCheck.role, 'Super Admin');
    assert.equal(allowedCheck.issuer, 'ssk-gas');
    assert.equal(allowedCheck.tokenVersion, 2);
  }

  // Wrong secret still fails signature
  const wrongSecretCheck = verifySessionToken(gasToken, {
    nowMs: now + 5_000,
    secret: 'wrong-secret-0123456789abcdef',
    allowedIssuers: ['ssk-express', 'ssk-gas'],
  });
  assert.equal(wrongSecretCheck.valid, false);
  if (!wrongSecretCheck.valid) assert.equal(wrongSecretCheck.reason, 'signature');

  // Unknown issuer is always rejected
  const evilToken = signLikeGas(
    {
      sub: 'admin',
      role: 'Super Admin',
      ver: 1,
      iat: now,
      exp: now + 86_400_000,
      iss: 'ssk-evil',
    },
    TEST_SECRET
  );
  const evilCheck = verifySessionToken(evilToken, {
    nowMs: now + 5_000,
    secret: TEST_SECRET,
    allowedIssuers: ['ssk-express', 'ssk-gas'],
  });
  assert.equal(evilCheck.valid, false);
  if (!evilCheck.valid) assert.equal(evilCheck.reason, 'invalid-claims');

  // Thai UTF-8 username parity
  const thaiGasToken = signLikeGas(
    {
      sub: 'สมชาย',
      role: 'Sale',
      ver: 1,
      iat: now,
      exp: now + 86_400_000,
      iss: 'ssk-gas',
    },
    TEST_SECRET
  );
  const thaiCheck = verifySessionToken(thaiGasToken, {
    nowMs: now + 5_000,
    secret: TEST_SECRET,
    allowedIssuers: ['ssk-express', 'ssk-gas'],
  });
  assert.equal(thaiCheck.valid, true);
  if (thaiCheck.valid) {
    assert.equal(thaiCheck.username, 'สมชาย');
    assert.equal(thaiCheck.role, 'Sale');
    assert.equal(thaiCheck.issuer, 'ssk-gas');
  }
});


