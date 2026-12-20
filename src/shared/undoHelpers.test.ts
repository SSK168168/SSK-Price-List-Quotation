import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertItemAtIndex,
  removeItemWithSnapshot,
  resolveUndoToastText,
} from './undoHelpers';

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

test('resolveUndoToastText switches message and action label dynamically by language', () => {
  const toast = {
    message: 'Fallback msg',
    messageTh: 'ลบรายการแล้ว',
    messageEn: 'Item deleted',
  };
  assert.deepEqual(resolveUndoToastText(toast, 'th'), {
    message: 'ลบรายการแล้ว',
    actionLabel: 'เลิกทำ',
  });
  assert.deepEqual(resolveUndoToastText(toast, 'en'), {
    message: 'Item deleted',
    actionLabel: 'Undo',
  });
  assert.deepEqual(
    resolveUndoToastText({ message: 'Plain msg' }, 'en'),
    {
      message: 'Plain msg',
      actionLabel: 'Undo',
    }
  );
  assert.deepEqual(
    resolveUndoToastText(
      { message: 'Plain msg', actionLabelTh: 'ย้อนคืน', actionLabelEn: 'Restore' },
      'th'
    ),
    {
      message: 'Plain msg',
      actionLabel: 'ย้อนคืน',
    }
  );
});
