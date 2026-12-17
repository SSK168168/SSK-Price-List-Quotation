import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSwipeOffset,
  resolveSwipeSnap,
  shouldLockHorizontalSwipe,
} from './swipeMath';

test('clampSwipeOffset restricts to [-maxSwipeWidth, 0]', () => {
  assert.equal(clampSwipeOffset(25, 120), 0);
  assert.equal(clampSwipeOffset(-60, 120), -60);
  assert.equal(clampSwipeOffset(-220, 120), -120);
});

test('shouldLockHorizontalSwipe ignores vertical scrolling and small jitter', () => {
  assert.equal(shouldLockHorizontalSwipe(-5, 0), false);
  assert.equal(shouldLockHorizontalSwipe(-15, 25), false);
  assert.equal(shouldLockHorizontalSwipe(-18, 8), true);
});

test('resolveSwipeSnap snaps open or closed smoothly based on threshold', () => {
  assert.equal(resolveSwipeSnap(-20, 120, false), 0);
  assert.equal(resolveSwipeSnap(-50, 120, false), -120);
  assert.equal(resolveSwipeSnap(-60, 120, true), 0);
  assert.equal(resolveSwipeSnap(-90, 120, true), -120);
});
