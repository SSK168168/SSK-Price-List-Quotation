import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PULL_MAX_PX,
  PULL_THRESHOLD_PX,
  areScrollAncestorsAtTop,
  computePullDistance,
  isPullTargetExcluded,
  resolvePullDirectionLock,
  shouldTriggerPullRefresh,
} from './pullToRefresh.ts';

test('computePullDistance applies rubber-band damping and caps at PULL_MAX_PX', () => {
  assert.equal(computePullDistance(-30), 0);
  assert.equal(computePullDistance(0), 0);
  assert.equal(computePullDistance(60), 30);
  assert.equal(computePullDistance(116), PULL_THRESHOLD_PX);
  const big = computePullDistance(900);
  assert.ok(big > PULL_THRESHOLD_PX && big <= PULL_MAX_PX);
});

test('resolvePullDirectionLock allows horizontal swipes and upward scrolling without blocking', () => {
  assert.equal(resolvePullDirectionLock(2, 4), 'undecided');
  assert.equal(resolvePullDirectionLock(4, 24), 'vertical');
  assert.equal(resolvePullDirectionLock(-22, 10), 'horizontal');
  assert.equal(resolvePullDirectionLock(18, 12), 'horizontal');
  assert.equal(resolvePullDirectionLock(0, -14), 'horizontal');
});

test('shouldTriggerPullRefresh activates at or above threshold', () => {
  assert.equal(shouldTriggerPullRefresh(PULL_THRESHOLD_PX - 1), false);
  assert.equal(shouldTriggerPullRefresh(PULL_THRESHOLD_PX), true);
  assert.equal(shouldTriggerPullRefresh(PULL_MAX_PX), true);
});

test('isPullTargetExcluded skips form fields, editable nodes, and modal dialogs', () => {
  assert.equal(isPullTargetExcluded('input', false, false), true);
  assert.equal(isPullTargetExcluded('TEXTAREA', false, false), true);
  assert.equal(isPullTargetExcluded('select', false, false), true);
  assert.equal(isPullTargetExcluded('div', true, false), true);
  assert.equal(isPullTargetExcluded('div', false, true), true);
  assert.equal(isPullTargetExcluded('div', false, false), false);
});

test('areScrollAncestorsAtTop requires every scrollable ancestor to be at top', () => {
  assert.equal(areScrollAncestorsAtTop([]), true);
  assert.equal(areScrollAncestorsAtTop([0, 0, 1]), true);
  assert.equal(areScrollAncestorsAtTop([0, 25]), false);
});
