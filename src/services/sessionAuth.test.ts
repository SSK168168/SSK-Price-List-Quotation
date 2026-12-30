import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRenewedSessionToken,
  clearSessionToken,
  getSessionGeneration,
  getSessionToken,
  RENEWED_SESSION_TOKEN_HEADER,
  resetSessionMemoryForTest,
  SESSION_TOKEN_STORAGE_KEY,
  setSessionToken,
} from './sessionAuth.ts';

function makeMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    _map: map,
  };
}

function makeFakeToken(sub: string, iat: number, exp: number): string {
  const payload = Buffer.from(
    JSON.stringify({ sub, role: 'Sale', ver: 1, iat, exp, iss: 'ssk-express' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `ssk1.${payload}.sig_${iat}`;
}

function withMockWindow(fn: (local: ReturnType<typeof makeMockStorage>, session: ReturnType<typeof makeMockStorage>) => void | Promise<void>) {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const local = makeMockStorage();
  const session = makeMockStorage();
  (globalThis as { window?: unknown }).window = {
    localStorage: local,
    sessionStorage: session,
    location: {
      origin: 'http://localhost:3000',
      href: 'http://localhost:3000/',
      search: '',
      pathname: '/',
      hostname: 'localhost',
      protocol: 'http:',
    },
  };
  clearSessionToken();
  return Promise.resolve(fn(local, session)).finally(() => {
    clearSessionToken();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
}

test('getSessionToken persists across fresh app boot when sessionStorage is empty', async () => {
  await withMockWindow((local, session) => {
    const token = makeFakeToken('saleA', 1_000, 86_401_000);
    setSessionToken(token);
    assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), token);
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);

    // Simulate closing and reopening the app: sessionStorage wiped & memory cache cleared
    session.clear();
    resetSessionMemoryForTest();
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);
    assert.equal(getSessionToken(), token);
  });
});

test('getSessionToken migrates legacy token from sessionStorage to localStorage', async () => {
  await withMockWindow((local, session) => {
    const legacyToken = makeFakeToken('saleA', 2_000, 86_402_000);
    session.setItem(SESSION_TOKEN_STORAGE_KEY, legacyToken);
    resetSessionMemoryForTest();

    assert.equal(getSessionToken(), legacyToken);
    assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), legacyToken);
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);
  });
});

test('clearSessionToken clears both localStorage and sessionStorage and rejects stale renewed token after logout', async () => {
  await withMockWindow((local, session) => {
    const initialToken = makeFakeToken('saleA', 1_000, 86_401_000);
    const renewedToken = makeFakeToken('saleA', 4_000_000, 90_400_000);
    local.setItem('sskUser', JSON.stringify({ username: 'saleA', role: 'Sale' }));
    setSessionToken(initialToken);
    // Also place a stale copy in sessionStorage to ensure logout removes both
    session.setItem(SESSION_TOKEN_STORAGE_KEY, initialToken);

    // Capture context of an in-flight request before logout
    const requestToken = getSessionToken();
    const requestGeneration = getSessionGeneration();

    // User logs out
    clearSessionToken();
    local.removeItem('sskUser');
    assert.equal(getSessionToken(), '');
    assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), null);
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);

    // Stale in-flight response arrives with a renewed token -> MUST NOT restore session
    const accepted = applyRenewedSessionToken(renewedToken, {
      requestToken,
      requestGeneration,
      expectedUsername: 'saleA',
    });
    assert.equal(accepted, false);
    assert.equal(getSessionToken(), '');
    assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), null);
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);
  });
});

test('applyRenewedSessionToken accepts same-user renewal and rejects user switch or mismatched subject', async () => {
  await withMockWindow((local, session) => {
    const tokenA1 = makeFakeToken('saleA', 1_000, 86_401_000);
    const tokenA2 = makeFakeToken('saleA', 4_000_000, 90_400_000);
    const tokenB1 = makeFakeToken('saleB', 5_000_000, 91_400_000);
    const tokenBWrong = makeFakeToken('saleB', 6_000_000, 92_400_000);

    local.setItem('sskUser', JSON.stringify({ username: 'saleA', role: 'Sale' }));
    setSessionToken(tokenA1);
    const reqGenA = getSessionGeneration();

    // Mismatched subject in renewed token -> rejected
    assert.equal(
      applyRenewedSessionToken(tokenBWrong, {
        requestToken: tokenA1,
        requestGeneration: reqGenA,
        expectedUsername: 'saleA',
      }),
      false
    );
    assert.equal(getSessionToken(), tokenA1);

    // Matching user & generation -> accepted and stored in localStorage
    assert.equal(
      applyRenewedSessionToken(tokenA2, {
        requestToken: tokenA1,
        requestGeneration: reqGenA,
        expectedUsername: 'saleA',
      }),
      true
    );
    assert.equal(getSessionToken(), tokenA2);
    assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), tokenA2);
    assert.equal(session.getItem(SESSION_TOKEN_STORAGE_KEY), null);

    // Duplicate stale response from tokenA1 after switching to saleB -> rejected
    local.setItem('sskUser', JSON.stringify({ username: 'saleB', role: 'Sale' }));
    setSessionToken(tokenB1);
    assert.equal(
      applyRenewedSessionToken(tokenA2, {
        requestToken: tokenA1,
        requestGeneration: reqGenA,
        expectedUsername: 'saleA',
      }),
      false
    );
    assert.equal(getSessionToken(), tokenB1);
  });
});

test('apiFetch applies x-renewed-session-token and GAS renewedSessionToken, ignores stale response after logout, and maps network errors to 503 (not 401)', async () => {
  await withMockWindow(async (local) => {
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/health')) {
        return new Response(JSON.stringify({ status: 'ok', backend: 'express' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, products: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const { fetchSyncSnapshot, ApiRequestError } = await import('./api.ts');
    const { resetExpressProbeForTest, waitForExpressBackendProbe } = await import('./backendRouter.ts');
    resetExpressProbeForTest();
    await waitForExpressBackendProbe();

    const token1 = makeFakeToken('saleA', 1_000, 86_401_000);
    const token2 = makeFakeToken('saleA', 4_000_000, 90_400_000);
    const token3 = makeFakeToken('saleA', 8_000_000, 94_400_000);
    const token4 = makeFakeToken('saleA', 12_000_000, 98_400_000);

    try {
      local.setItem('sskUser', JSON.stringify({ username: 'saleA', role: 'Sale' }));
      setSessionToken(token1);

      // 1. Express response with x-renewed-session-token updates localStorage token
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: true, products: [] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            [RENEWED_SESSION_TOKEN_HEADER]: token2,
          },
        })) as typeof fetch;

      await fetchSyncSnapshot('saleA');
      assert.equal(getSessionToken(), token2);
      assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), token2);

      // 2. User logs out while request is in flight -> renewed token MUST NOT be saved back
      globalThis.fetch = (async () => {
        clearSessionToken();
        local.removeItem('sskUser');
        return new Response(JSON.stringify({ success: true, products: [] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            [RENEWED_SESSION_TOKEN_HEADER]: token3,
          },
        });
      }) as typeof fetch;

      await fetchSyncSnapshot('saleA');
      assert.equal(getSessionToken(), '');
      assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), null);

      // 3. Network drop throws 503 (never 401) and keeps session token intact
      local.setItem('sskUser', JSON.stringify({ username: 'saleA', role: 'Sale' }));
      setSessionToken(token2);
      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;

      await assert.rejects(
        () => fetchSyncSnapshot('saleA'),
        (err: unknown) => err instanceof ApiRequestError && err.status === 503
      );
      assert.equal(getSessionToken(), token2);

      // 4. GAS runtime response with renewedSessionToken updates localStorage token
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win.google = {
        script: {
          run: {
            withSuccessHandler(cb: (res: unknown) => void) {
              return {
                withFailureHandler() {
                  return {
                    gasApiDispatch() {
                      cb({ success: true, status: 200, products: [], renewedSessionToken: token4 });
                    },
                  };
                },
              };
            },
          },
        },
      };
      await fetchSyncSnapshot('saleA');
      assert.equal(getSessionToken(), token4);
      assert.equal(local.getItem(SESSION_TOKEN_STORAGE_KEY), token4);
      delete win.google;
    } finally {
      globalThis.fetch = prevFetch;
    }
  });
});
