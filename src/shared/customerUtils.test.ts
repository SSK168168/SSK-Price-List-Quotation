import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatchingCustomer, normalizeCustomerBranch, sortCustomers } from './customerUtils';
import type { Customer } from './types';

const sampleCustomers: Customer[] = [
  { id: '1', code: '02-002', name: 'ร้านค้า ฮนกฮูก', address: '', taxId: '', phone: '', shipping: '', paymentTerm: '30', updatedAt: '2026-12-15T00:00:00Z' },
  { id: '2', code: '01-001', name: 'บริษัท บี จำกัด', address: '', taxId: '', phone: '', shipping: '', paymentTerm: 'เงินสด', updatedAt: '2026-12-15T00:00:00Z' },
  { id: '3', code: '01-003', name: 'หจก. กไก่', address: '', taxId: '', phone: '', shipping: '', paymentTerm: '60', updatedAt: '2026-12-15T00:00:00Z' },
];

test('sortCustomers sorts by code numeric order when mode is code', () => {
  const sorted = sortCustomers(sampleCustomers, 'code');
  assert.equal(sorted[0].code, '01-001');
  assert.equal(sorted[1].code, '01-003');
  assert.equal(sorted[2].code, '02-002');
});

test('sortCustomers sorts by Thai alphabet (ก-ฮ) when mode is name', () => {
  const sorted = sortCustomers(sampleCustomers, 'name');
  assert.equal(sorted[0].name, 'บริษัท บี จำกัด');
  assert.equal(sorted[1].name, 'ร้านค้า ฮนกฮูก');
  assert.equal(sorted[2].name, 'หจก. กไก่');
});

test('findMatchingCustomer matches case-insensitively by customer code or name', () => {
  assert.equal(findMatchingCustomer(sampleCustomers, ' 01-001 ')?.paymentTerm, 'เงินสด');
  assert.equal(findMatchingCustomer(sampleCustomers, '', 'หจก. กไก่')?.paymentTerm, '60');
  assert.equal(findMatchingCustomer(sampleCustomers, 'NOPE', 'ไม่มี'), undefined);
});

test('normalizeCustomerBranch trims whitespace and returns empty string for blank values', () => {
  assert.equal(normalizeCustomerBranch('  สำนักงานใหญ่  '), 'สำนักงานใหญ่');
  assert.equal(normalizeCustomerBranch('   '), '');
  assert.equal(normalizeCustomerBranch(null), '');
  assert.equal(normalizeCustomerBranch(undefined), '');
});
