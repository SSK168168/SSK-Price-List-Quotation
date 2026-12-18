import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arabicNumberToEnglishText,
  getCategoryLabel,
  getPaymentTermLabel,
  normalizeLanguage,
} from './i18n.ts';

test('normalizeLanguage defaults safely to Thai and recognizes English', () => {
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('EN'), 'en');
  assert.equal(normalizeLanguage('th'), 'th');
  assert.equal(normalizeLanguage(null), 'th');
});

test('arabicNumberToEnglishText converts zero, whole Baht, and Baht+Satang accurately', () => {
  assert.equal(arabicNumberToEnglishText(0), 'Zero Baht Only');
  assert.equal(arabicNumberToEnglishText(100), 'One Hundred Baht Only');
  assert.equal(
    arabicNumberToEnglishText(1245.5),
    'One Thousand Two Hundred Forty-Five Baht and Fifty Satang'
  );
  assert.equal(
    arabicNumberToEnglishText(630.05),
    'Six Hundred Thirty Baht and Five Satang'
  );
});

test('getCategoryLabel and getPaymentTermLabel return localized corporate labels', () => {
  assert.equal(getCategoryLabel('HARDWARE', 'en').label, 'Hardware & Door Fittings');
  assert.equal(getCategoryLabel('TOOLS', 'th').label, 'เครื่องมือช่างและอุปกรณ์เซฟตี้');
  assert.equal(getCategoryLabel('อุปกรณ์ไฟฟ้า', 'th').label, 'อุปกรณ์ไฟฟ้า');
  assert.equal(getPaymentTermLabel('เงินสด', 'en'), 'Cash');
  assert.equal(getPaymentTermLabel('30', 'en'), '30 Days');
  assert.equal(getPaymentTermLabel('30', 'th'), '30 วัน');
});
