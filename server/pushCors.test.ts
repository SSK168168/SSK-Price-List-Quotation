import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPushCorsHeaders, isAllowedPushOrigin } from './pushCors.ts';

test('isAllowedPushOrigin accepts valid HTTPS origins and localhost dev origins', () => {
  assert.equal(isAllowedPushOrigin('https://user.github.io'), true);
  assert.equal(isAllowedPushOrigin('https://ssk-app.vercel.app'), true);
  assert.equal(isAllowedPushOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedPushOrigin('http://127.0.0.1:5173'), true);
});

test('isAllowedPushOrigin rejects wildcard, null, paths, and insecure non-localhost HTTP origins', () => {
  assert.equal(isAllowedPushOrigin('*'), false);
  assert.equal(isAllowedPushOrigin('null'), false);
  assert.equal(isAllowedPushOrigin(''), false);
  assert.equal(isAllowedPushOrigin('https://user.github.io/ssk-app'), false);
  assert.equal(isAllowedPushOrigin('http://example.com'), false);
  assert.equal(isAllowedPushOrigin('javascript:alert(1)'), false);
});

test('applyPushCorsHeaders reflects valid HTTPS origin without wildcard and appends Vary: Origin', () => {
  const headers = new Map<string, string>();
  const mockReq = {
    header: (name: string) => (name.toLowerCase() === 'origin' ? 'https://user.github.io' : undefined),
  };
  const mockRes = {
    getHeader: (name: string) => headers.get(name),
    setHeader: (name: string, val: string) => {
      headers.set(name, val);
    },
  };

  const applied = applyPushCorsHeaders(mockReq, mockRes);
  assert.equal(applied, true);
  assert.equal(headers.get('Access-Control-Allow-Origin'), 'https://user.github.io');
  assert.equal(headers.get('Vary'), 'Origin');
  assert.equal(headers.get('Access-Control-Allow-Headers'), 'Content-Type, x-username, x-session-token');
  assert.equal(headers.get('Access-Control-Allow-Methods'), 'GET, POST, OPTIONS');
});

test('applyPushCorsHeaders does not emit ACAO header for invalid or missing origins', () => {
  const headers = new Map<string, string>();
  const mockReq = {
    header: (name: string) => (name.toLowerCase() === 'origin' ? 'http://evil.example.com' : undefined),
  };
  const mockRes = {
    getHeader: (name: string) => headers.get(name),
    setHeader: (name: string, val: string) => {
      headers.set(name, val);
    },
  };

  const applied = applyPushCorsHeaders(mockReq, mockRes);
  assert.equal(applied, false);
  assert.equal(headers.has('Access-Control-Allow-Origin'), false);
});

test('isAllowedPushOrigin disables wildcard deploy suffix matching when ALLOWED_ORIGINS is explicitly configured', () => {
  const prevAllowed = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'https://trusted-app.vercel.app';
  try {
    assert.equal(isAllowedPushOrigin('https://trusted-app.vercel.app'), true);
    assert.equal(isAllowedPushOrigin('https://attacker-app.vercel.app'), false);
    assert.equal(isAllowedPushOrigin('https://random.github.io'), false);
  } finally {
    if (prevAllowed === undefined) {
      delete process.env.ALLOWED_ORIGINS;
    } else {
      process.env.ALLOWED_ORIGINS = prevAllowed;
    }
  }
});
