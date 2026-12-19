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
