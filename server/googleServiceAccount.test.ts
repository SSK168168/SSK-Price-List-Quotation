import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ServiceAccountTokenProvider,
  buildServiceAccountJwtAssertion,
  parseServiceAccountFromEnv,
  sanitizeSheetsErrorMessage,
} from './googleServiceAccount';

function createTestRsaKeypair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

test('parseServiceAccountFromEnv parses raw JSON, base64 JSON, and split email/key env vars', () => {
  const { privateKey } = createTestRsaKeypair();
  const escapedKey = privateKey.replace(/\n/g, '\\n');

  const jsonParsed = parseServiceAccountFromEnv({
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: 'ssk-sync@project.iam.gserviceaccount.com',
      private_key: escapedKey,
    }),
  });
  assert.ok(jsonParsed);
  assert.equal(jsonParsed.clientEmail, 'ssk-sync@project.iam.gserviceaccount.com');
  assert.ok(jsonParsed.privateKey.includes('\n'));

  const b64Parsed = parseServiceAccountFromEnv({
    GOOGLE_SERVICE_ACCOUNT_JSON: Buffer.from(
      JSON.stringify({
        client_email: 'b64@project.iam.gserviceaccount.com',
        private_key: privateKey,
      }),
      'utf8'
    ).toString('base64'),
  });
  assert.equal(b64Parsed?.clientEmail, 'b64@project.iam.gserviceaccount.com');

  const splitParsed = parseServiceAccountFromEnv({
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'split@project.iam.gserviceaccount.com',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: escapedKey,
  });
  assert.equal(splitParsed?.clientEmail, 'split@project.iam.gserviceaccount.com');

  assert.equal(parseServiceAccountFromEnv({}), null);
});

test('buildServiceAccountJwtAssertion produces valid RS256 signed JWT', () => {
  const { publicKey, privateKey } = createTestRsaKeypair();
  const jwt = buildServiceAccountJwtAssertion({
    clientEmail: 'svc@project.iam.gserviceaccount.com',
    privateKey,
    nowSec: 1700000000,
  });

  const parts = jwt.split('.');
  assert.equal(parts.length, 3);

  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.equal(payload.iss, 'svc@project.iam.gserviceaccount.com');
  assert.equal(payload.scope, 'https://www.googleapis.com/auth/spreadsheets');
  assert.equal(payload.iat, 1700000000);
  assert.equal(payload.exp, 1700003600);

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  assert.equal(verifier.verify(publicKey, Buffer.from(parts[2], 'base64url')), true);
});

test('ServiceAccountTokenProvider caches tokens and handles unconfigured mode safely', async () => {
  const unconfigured = new ServiceAccountTokenProvider(null);
  assert.deepEqual(unconfigured.getPublicStatus(), { configured: false, clientEmail: null });
  assert.equal(await unconfigured.getAccessToken(), null);

  const { privateKey } = createTestRsaKeypair();
  let tokenCalls = 0;
  const provider = new ServiceAccountTokenProvider(
    {
      clientEmail: 'bot@project.iam.gserviceaccount.com',
      privateKey,
      tokenUri: 'https://oauth2.googleapis.com/token',
    },
    (async () => {
      tokenCalls += 1;
      return new Response(
        JSON.stringify({ access_token: `tok-${tokenCalls}`, expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch
  );

  assert.deepEqual(provider.getPublicStatus(), {
    configured: true,
    clientEmail: 'bot@project.iam.gserviceaccount.com',
  });
  assert.equal(await provider.getAccessToken(), 'tok-1');
  assert.equal(await provider.getAccessToken(), 'tok-1');
  assert.equal(tokenCalls, 1);

  provider.invalidate();
  assert.equal(await provider.getAccessToken(), 'tok-2');
  assert.equal(tokenCalls, 2);
});

test('sanitizeSheetsErrorMessage redacts private keys and bearer tokens', () => {
  const dirty = new Error(
    'Failed with Bearer ya29.abc123_secret and -----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----'
  );
  const clean = sanitizeSheetsErrorMessage(dirty);
  assert.equal(clean.includes('ya29.abc123_secret'), false);
  assert.equal(clean.includes('MIIE'), false);
  assert.ok(clean.includes('[REDACTED]'));
  assert.ok(clean.includes('[REDACTED_KEY]'));
});
