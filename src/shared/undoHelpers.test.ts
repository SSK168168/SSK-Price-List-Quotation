import test from 'node:test';
import assert from 'node:assert/strict';
import { insertItemAtIndex, removeItemWithSnapshot } from './undoHelpers';

test('removeItemWithSnapshot removes matching item and captures original index', () => {
  const items = [
    { id: 'a', name: 'One' },
    { id: 'b', name: 'Two' },
    { id: 'c', name: 'Three' },
  ];
  const res = removeItemWithSnapshot(items, (it) => it.id === 'b');
  assert.equal(res.removedIndex, 1);
  assert.deepEqual(res.removed, { id: 'b', name: 'Two' });
  assert.deepEqual(
    res.nextList.map((i) => i.id),
    ['a', 'c']
  );

  const restored = insertItemAtIndex(res.nextList, res.removed!, res.removedIndex);
  assert.deepEqual(restored, items);
});

test('insertItemAtIndex clamps out-of-range indices safely', () => {
  assert.deepEqual(insertItemAtIndex(['a', 'b'], 'z', 99), ['a', 'b', 'z']);
  assert.deepEqual(insertItemAtIndex(['a', 'b'], 'z', -5), ['z', 'a', 'b']);
});
