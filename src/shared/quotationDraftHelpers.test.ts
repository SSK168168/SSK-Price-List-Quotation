import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuotationDraftStorageKey,
  clearQuotationDraftFromStorage,
  detectProductNoteAlert,
  hasMeaningfulQuotationDraft,
  loadQuotationDraftFromStorage,
  saveQuotationDraftToStorage,
  type StorageLike,
} from './quotationDraftHelpers.ts';
import type { QuotationDraft } from './types.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function makeBlankDraft(overrides: Partial<QuotationDraft> = {}): QuotationDraft {
  return {
    quoteNumber: 'QT6912022',
    date: '24 ธ.ค. 2569',
    customerId: '',
    customerName: '',
    customerBranch: '',
    customerAddress: '',
    customerTaxId: '',
    customerContact: '',
    customerShipping: '',
    validDays: '30',
    paymentTerm: '30',
    salesContact: 'Sales A',
    salesPhone: '081-111-2222',
    note: '',
    internalNote: '',
    includeVat: false,
    items: [],
    ...overrides,
  };
}

test('detectProductNoteAlert flags out-of-stock and important product remarks without false positives', () => {
  const outOfStock = detectProductNoteAlert('ของหมด');
  assert.ok(outOfStock);
  assert.equal(outOfStock.kind, 'out-of-stock');
  assert.match(outOfStock.messageTh, /ของหมด/);

  const standaloneOut = detectProductNoteAlert('หมด');
  assert.ok(standaloneOut);
  assert.equal(standaloneOut.kind, 'out-of-stock');

  const waitingStock = detectProductNoteAlert('รอของเข้า');
  assert.ok(waitingStock);
  assert.equal(waitingStock.kind, 'out-of-stock');

  const noReturn = detectProductNoteAlert('ไม่รับเปลี่ยน/คืน');
  assert.ok(noReturn);
  assert.equal(noReturn.kind, 'important');
  assert.match(noReturn.messageTh, /ไม่รับเปลี่ยน\/คืน/);

  const minQty = detectProductNoteAlert('ขั้นต่ำ 12 อัน');
  assert.ok(minQty);
  assert.equal(minQty.kind, 'important');

  const checkPrice = detectProductNoteAlert('ราคา: เช็คราคา');
  assert.ok(checkPrice);
  assert.equal(checkPrice.kind, 'important');

  const combinedPromoAndOut = detectProductNoteAlert('ของหมด ยกลังลด 5%');
  assert.ok(combinedPromoAndOut);
  assert.equal(combinedPromoAndOut.kind, 'out-of-stock');

  // Empty, dash, or pure dimension/promo notes must NOT trigger false stock warnings
  assert.equal(detectProductNoteAlert('-'), null);
  assert.equal(detectProductNoteAlert(''), null);
  assert.equal(detectProductNoteAlert('ยกลังลด 5%'), null);
  assert.equal(detectProductNoteAlert('11 แถม 1'), null);
  assert.equal(detectProductNoteAlert('1.0kg./ม้วน'), null);
  assert.equal(detectProductNoteAlert('ทั้งหมด 100 ตัว'), null);
});

test('hasMeaningfulQuotationDraft ignores blank draft and detects items, customer, note, internalNote, or edit mode', () => {
  assert.equal(hasMeaningfulQuotationDraft(makeBlankDraft(), false), false);
  assert.equal(hasMeaningfulQuotationDraft(makeBlankDraft({ customerName: 'ร้าน ก' }), false), true);
  assert.equal(hasMeaningfulQuotationDraft(makeBlankDraft({ note: 'ส่งเช้า' }), false), true);
  assert.equal(hasMeaningfulQuotationDraft(makeBlankDraft({ internalNote: 'ลดพิเศษเพราะลูกค้าเก่า' }), false), true);
  assert.equal(hasMeaningfulQuotationDraft(makeBlankDraft(), true), true);
});

test('auto-save draft storage saves, restores with internalNote + items, scopes by user, and clears cleanly', () => {
  const storage = createMemoryStorage();

  // Blank draft should not persist
  assert.equal(
    saveQuotationDraftToStorage(storage, 'admin', makeBlankDraft(), false),
    null
  );
  assert.equal(loadQuotationDraftFromStorage(storage, 'admin'), null);

  const populated = makeBlankDraft({
    customerId: 'C-01',
    customerName: 'บจก. ตัวอย่าง',
    note: 'ยืนราคา 30 วัน',
    internalNote: 'นัดส่งวันศุกร์เช้า · ลดราคาพิเศษอนุมัติแล้ว',
    includeVat: true,
    items: [
      {
        id: 'qi-1',
        productId: 'p-1',
        code: '01-03-1288',
        name: 'สินค้าทดสอบ',
        pkg: '1 : 12',
        unit: 'ชิ้น',
        basePrice: 120,
        customPrice: 110,
        qty: 5,
        customDiscount: '10%',
        itemDiscVal: 5,
        statusMode: 'normal',
        includeCash: true,
        cashPercent: '3%',
        note: 'ของหมด',
      },
    ],
  });

  const saved = saveQuotationDraftToStorage(
    storage,
    'Admin',
    populated,
    true,
    '2026-12-24T01:00:00.000Z'
  );
  assert.ok(saved);
  assert.equal(buildQuotationDraftStorageKey('Admin'), 'sskQuotationDraft:admin');

  // Another user shouldn't see admin's draft
  assert.equal(loadQuotationDraftFromStorage(storage, 'sale1'), null);

  // Restored draft preserves internalNote, edit flag, and items
  const restored = loadQuotationDraftFromStorage(storage, 'admin');
  assert.ok(restored);
  assert.equal(restored.isEditingQuotation, true);
  assert.equal(restored.savedAt, '2026-12-24T01:00:00.000Z');
  assert.equal(restored.draft.customerName, 'บจก. ตัวอย่าง');
  assert.equal(restored.draft.internalNote, 'นัดส่งวันศุกร์เช้า · ลดราคาพิเศษอนุมัติแล้ว');
  assert.equal(restored.draft.items.length, 1);
  assert.equal(restored.draft.items[0].note, 'ของหมด');
  assert.equal(restored.draft.items[0].itemDiscVal, 5);

  // Corrupt JSON does not throw
  storage.setItem(buildQuotationDraftStorageKey('admin'), '{not-json');
  assert.equal(loadQuotationDraftFromStorage(storage, 'admin'), null);

  // Clear removes stored key
  saveQuotationDraftToStorage(storage, 'admin', populated, false);
  assert.ok(loadQuotationDraftFromStorage(storage, 'admin'));
  clearQuotationDraftFromStorage(storage, 'admin');
  assert.equal(loadQuotationDraftFromStorage(storage, 'admin'), null);
});
