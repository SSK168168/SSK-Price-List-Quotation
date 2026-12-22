import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAppHistoryState,
  clearAllBackOverlays,
  createPageStack,
  getBackOverlayCount,
  hasBackOverlays,
  isAppHistoryState,
  popTopBackOverlay,
  pushPageToStack,
  registerBackOverlay,
  resolvePopNavigation,
  resolveProductCategoryFilterOnNavigation,
} from './historyBack';

test('isAppHistoryState validates guard and page entries accurately', () => {
  assert.equal(isAppHistoryState(null), false);
  assert.equal(isAppHistoryState({ page: 'home' }), false);
  assert.equal(isAppHistoryState(buildAppHistoryState('guard', 'home', 0)), true);
  assert.equal(isAppHistoryState(buildAppHistoryState('page', 'history', 2)), true);
  assert.equal(
    isAppHistoryState({ __sskApp: true, kind: 'page', page: 'unknown', depth: 1 }),
    false
  );
});

test('pushPageToStack builds exact trail and resets to home when navigating home', () => {
  let stack = createPageStack('home');
  assert.deepEqual(stack, ['home']);

  stack = pushPageToStack(stack, 'products');
  assert.deepEqual(stack, ['home', 'products']);

  // Duplicate consecutive page should not push twice
  stack = pushPageToStack(stack, 'products');
  assert.deepEqual(stack, ['home', 'products']);

  stack = pushPageToStack(stack, 'history');
  stack = pushPageToStack(stack, 'quotation');
  assert.deepEqual(stack, ['home', 'products', 'history', 'quotation']);

  // Navigating to home resets base so Back on home stays on home
  stack = pushPageToStack(stack, 'home');
  assert.deepEqual(stack, ['home']);
});

test('resolvePopNavigation walks step-by-step back to previous pages until home, then traps home', () => {
  let stack = createPageStack('home');
  stack = pushPageToStack(stack, 'products');
  stack = pushPageToStack(stack, 'history');
  stack = pushPageToStack(stack, 'quotation');

  // Step 1: quotation (edit mode from history) -> history
  const step1 = resolvePopNavigation({
    currentPage: 'quotation',
    pageStack: stack,
    statePage: 'history',
    stateKind: 'page',
    hasOpenOverlay: false,
  });
  assert.equal(step1.action, 'navigate');
  assert.equal(step1.nextPage, 'history');
  assert.deepEqual(step1.nextStack, ['home', 'products', 'history']);
  assert.equal(step1.repushState, false);

  // Step 2: history -> products
  const step2 = resolvePopNavigation({
    currentPage: 'history',
    pageStack: step1.nextStack,
    statePage: 'products',
    stateKind: 'page',
    hasOpenOverlay: false,
  });
  assert.equal(step2.action, 'navigate');
  assert.equal(step2.nextPage, 'products');
  assert.deepEqual(step2.nextStack, ['home', 'products']);
  assert.equal(step2.repushState, false);

  // Step 3: products -> home
  const step3 = resolvePopNavigation({
    currentPage: 'products',
    pageStack: step2.nextStack,
    statePage: 'home',
    stateKind: 'page',
    hasOpenOverlay: false,
  });
  assert.equal(step3.action, 'navigate');
  assert.equal(step3.nextPage, 'home');
  assert.deepEqual(step3.nextStack, ['home']);
  assert.equal(step3.repushState, false);

  // Step 4: home -> stays on home and re-pushes home guard entry
  const step4 = resolvePopNavigation({
    currentPage: 'home',
    pageStack: step3.nextStack,
    statePage: 'home',
    stateKind: 'guard',
    hasOpenOverlay: false,
  });
  assert.equal(step4.action, 'stay-home');
  assert.equal(step4.nextPage, 'home');
  assert.deepEqual(step4.nextStack, ['home']);
  assert.equal(step4.repushState, true);
  assert.equal(step4.repushDepth, 1);
});

test('resolvePopNavigation closes open overlays before navigating away', () => {
  const decision = resolvePopNavigation({
    currentPage: 'products',
    pageStack: ['home', 'products'],
    statePage: 'home',
    stateKind: 'page',
    hasOpenOverlay: true,
  });
  assert.equal(decision.action, 'close-overlay');
  assert.equal(decision.nextPage, 'products');
  assert.deepEqual(decision.nextStack, ['home', 'products']);
  assert.equal(decision.repushState, true);
  assert.equal(decision.repushDepth, 2);
});

test('resolvePopNavigation handles guard state from non-home page cleanly', () => {
  const decision = resolvePopNavigation({
    currentPage: 'backorders',
    pageStack: ['home', 'backorder-records', 'backorders'],
    statePage: 'home',
    stateKind: 'guard',
    hasOpenOverlay: false,
  });
  assert.equal(decision.action, 'navigate');
  assert.equal(decision.nextPage, 'home');
  assert.deepEqual(decision.nextStack, ['home']);
  assert.equal(decision.repushState, true);
  assert.equal(decision.repushDepth, 1);
});

test('resolvePopNavigation handles null browser state by stepping back via stack and re-pushing', () => {
  const decision = resolvePopNavigation({
    currentPage: 'backorders',
    pageStack: ['home', 'backorder-records', 'backorders'],
    statePage: null,
    stateKind: null,
    hasOpenOverlay: false,
  });
  assert.equal(decision.action, 'navigate');
  assert.equal(decision.nextPage, 'backorder-records');
  assert.deepEqual(decision.nextStack, ['home', 'backorder-records']);
  assert.equal(decision.repushState, true);
});

test('resolvePopNavigation keeps strict LIFO order even when history state drifts', () => {
  const decision = resolvePopNavigation({
    currentPage: 'backorders',
    pageStack: ['home', 'backorder-records', 'backorders'],
    statePage: 'customers',
    stateKind: 'page',
    hasOpenOverlay: false,
  });
  assert.equal(decision.action, 'navigate');
  assert.equal(decision.nextPage, 'backorder-records');
  assert.deepEqual(decision.nextStack, ['home', 'backorder-records']);
  assert.equal(decision.repushState, true);
});

test('LIFO overlay stack pops most recently opened modal first and ignores unmounted entries', () => {
  clearAllBackOverlays();
  const closed: string[] = [];

  const unsubDetail = registerBackOverlay('detail', () => closed.push('detail'));
  registerBackOverlay('form', () => closed.push('form'));
  registerBackOverlay('confirm', () => closed.push('confirm'));

  assert.equal(hasBackOverlays(), true);
  assert.equal(getBackOverlayCount(), 3);

  assert.equal(popTopBackOverlay(), true);
  assert.deepEqual(closed, ['confirm']);

  // Simulate user closing detail manually before pressing back
  unsubDetail();
  assert.equal(getBackOverlayCount(), 1);

  assert.equal(popTopBackOverlay(), true);
  assert.deepEqual(closed, ['confirm', 'form']);

  assert.equal(hasBackOverlays(), false);
  assert.equal(popTopBackOverlay(), false);
});

test('resolveProductCategoryFilterOnNavigation resets to all categories unless explicitly entering products with a category', () => {
  assert.equal(
    resolveProductCategoryFilterOnNavigation({ nextPage: 'products' }),
    ''
  );
  assert.equal(
    resolveProductCategoryFilterOnNavigation({ nextPage: 'products', explicitCategoryFilter: '' }),
    ''
  );
  assert.equal(
    resolveProductCategoryFilterOnNavigation({ nextPage: 'products', explicitCategoryFilter: 'col:tools' }),
    'col:tools'
  );
  assert.equal(
    resolveProductCategoryFilterOnNavigation({ nextPage: 'home', explicitCategoryFilter: 'col:tools' }),
    ''
  );
  assert.equal(
    resolveProductCategoryFilterOnNavigation({ nextPage: 'quotation', explicitCategoryFilter: 'col:hardware' }),
    ''
  );
});
