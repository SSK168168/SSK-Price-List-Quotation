import test from 'node:test';
import assert from 'node:assert/strict';
import { ClientMutationQueue } from './mutationQueue';

test('ClientMutationQueue runs tasks strictly in FIFO order, tracks pendingCount, and retries 429', async () => {
  const queue = new ClientMutationQueue();
  const order: string[] = [];
  const counts: number[] = [];
  const unsubscribe = queue.subscribe((c) => counts.push(c));

  let attempts = 0;
  const p1 = queue.enqueue({
    label: 'first',
    execute: async () => {
      attempts += 1;
      if (attempts === 1) {
        throw Object.assign(new Error('429 busy'), { status: 429 });
      }
      order.push('first');
      return 'ok1';
    },
    onSuccess: (res) => order.push(`done:${res}`),
  });

  const p2 = queue.enqueue({
    label: 'second',
    execute: async () => {
      order.push('second');
      return 'ok2';
    },
    onSuccess: (res) => order.push(`done:${res}`),
  });

  await Promise.all([p1, p2]);
  unsubscribe();

  assert.equal(attempts, 2);
  assert.deepEqual(order, ['first', 'done:ok1', 'second', 'done:ok2']);
  assert.equal(queue.hasPendingMutations(), false);
  assert.equal(counts[counts.length - 1], 0);
});

test('ClientMutationQueue invokes onError on non-retryable 409 conflicts without retrying', async () => {
  const queue = new ClientMutationQueue();
  let calls = 0;
  let capturedConflict: unknown = null;

  await queue.enqueue({
    label: 'quoteConflict',
    execute: async () => {
      calls += 1;
      throw Object.assign(new Error('เลขที่ใบเสนอราคาซ้ำ'), {
        status: 409,
        conflict: true,
        nextQuoteNumber: 'QT6912009',
      });
    },
    onError: (err) => {
      capturedConflict = err;
    },
  });

  assert.equal(calls, 1);
  assert.equal((capturedConflict as { conflict?: boolean }).conflict, true);
  assert.equal((capturedConflict as { nextQuoteNumber?: string }).nextQuoteNumber, 'QT6912009');
  assert.equal(queue.hasPendingMutations(), false);
});

test('ClientMutationQueue persists offline outbox without passwords and replays entries with retry cleanup', async () => {
  const { loadOfflineOutbox } = await import('./mutationQueue');
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  const queue = new ClientMutationQueue();
  // Password-bearing payloads must never be persisted to offline storage
  assert.equal(
    queue.persistOfflineEntry(
      { label: 'saveUser', method: 'POST', path: '/api/users', body: { username: 'x', password: 'secret-password' } },
      mockStorage
    ),
    null
  );
  assert.equal(loadOfflineOutbox(mockStorage).length, 0);

  queue.persistOfflineEntry(
    { label: 'saveQuote1', method: 'POST', path: '/api/quotations', body: { quoteNumber: 'QT-1' } },
    mockStorage
  );
  queue.persistOfflineEntry(
    { label: 'saveQuote2', method: 'POST', path: '/api/quotations', body: { quoteNumber: 'QT-2' } },
    mockStorage
  );
  assert.equal(loadOfflineOutbox(mockStorage).length, 2);

  const replayed: string[] = [];
  const res = await queue.replayOfflineOutbox(async (entry) => {
    if (entry.label === 'saveQuote2') {
      throw Object.assign(new Error('network error'), { status: 503 });
    }
    replayed.push(entry.label);
  }, mockStorage);

  assert.deepEqual(replayed, ['saveQuote1']);
  assert.equal(res.succeeded, 1);
  assert.equal(res.remaining, 1);
  assert.equal(loadOfflineOutbox(mockStorage)[0].label, 'saveQuote2');
  assert.equal(loadOfflineOutbox(mockStorage)[0].retries, 1);
});

