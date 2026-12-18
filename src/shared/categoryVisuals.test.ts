import test from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryVisualTheme, resolveCategoryVisualKey } from './categoryVisuals.ts';

test('resolveCategoryVisualKey maps all 10 reference Thai categories to expected icons', () => {
  assert.equal(resolveCategoryVisualKey('อุปกรณ์ประตู-หน้าต่างและกุญแจ'), 'doors');
  assert.equal(resolveCategoryVisualKey('น็อต สกรู ตะปู และอุปกรณ์ยึด'), 'fasteners');
  assert.equal(resolveCategoryVisualKey('ประปาและสุขภัณฑ์'), 'plumbing');
  assert.equal(resolveCategoryVisualKey('เครื่องมือช่าง'), 'tools');
  assert.equal(resolveCategoryVisualKey('สี เคมีภัณฑ์ และกาว'), 'paint');
  assert.equal(resolveCategoryVisualKey('งานขัด ตัด เจียร'), 'abrasives');
  assert.equal(resolveCategoryVisualKey('วัสดุก่อสร้างและงานปูน'), 'construction');
  assert.equal(resolveCategoryVisualKey('อุปกรณ์การเกษตรและทำสวน'), 'agriculture');
  assert.equal(resolveCategoryVisualKey('อุปกรณ์ทำความสะอาดและบรรจุภัณฑ์'), 'cleaning');
  assert.equal(resolveCategoryVisualKey('อื่นๆ'), 'other');
  assert.equal(resolveCategoryVisualKey('อื่นๆ / ทั่วไป'), 'other');
});

test('resolveCategoryVisualKey maps standard fallback codes and mixed categories cleanly', () => {
  assert.equal(resolveCategoryVisualKey('วัสดุก่อสร้างและไฟฟ้าประปา'), 'construction');
  assert.equal(resolveCategoryVisualKey('อุปกรณ์ไฟฟ้าและแสงสว่าง'), 'electrical');
  assert.equal(resolveCategoryVisualKey('ไม่ระบุประเภท'), 'other');
  assert.equal(resolveCategoryVisualKey('ฮาร์ดแวร์', ['HARDWARE']), 'doors');
  assert.equal(resolveCategoryVisualKey('เครื่องมือช่าง', ['TOOLS']), 'tools');
  assert.equal(resolveCategoryVisualKey('สินค้าสั่งผลิตพิเศษ'), 'default');
});

test('getCategoryVisualTheme returns distinct color classes per visual key', () => {
  const doors = getCategoryVisualTheme('อุปกรณ์ประตู-หน้าต่างและกุญแจ');
  const other = getCategoryVisualTheme('อื่นๆ');
  assert.equal(doors.visualKey, 'doors');
  assert.match(doors.bg, /cyan/);
  assert.equal(other.visualKey, 'other');
  assert.match(other.bg, /slate/);
});
