import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OWNER_FILTER_ALL,
  OWNER_FILTER_UNASSIGNED,
  buildCustomerOwnerFilterOptions,
  filterCustomersByOwner,
  filterCustomersForOwnerAndSearch,
  isOwnerFilterEmptyState,
  resolveSelectedOwnerOption,
} from './customerOwnerFilter.ts';
import { paginateItems } from './pagination.ts';
import type { AssignableUserOption, Customer } from './types.ts';

function makeCustomer(
  id: string,
  code: string,
  name: string,
  ownerUsername?: string,
  extra: Partial<Customer> = {}
): Customer {
  return {
    id,
    code,
    name,
    address: '',
    taxId: '',
    phone: '',
    shipping: '',
    paymentTerm: '30',
    ownerUsername,
    updatedAt: '2026-12-26T00:00:00.000Z',
    ...extra,
  };
}

const sampleUsers: AssignableUserOption[] = [
  { id: 'u1', username: 'admin1', name: 'ผู้ดูแล', role: 'Admin', status: 'Active' },
  { id: 'u2', username: 'sale1', name: 'สมชาย', role: 'Sale', status: 'Active' },
  { id: 'u3', username: 'sale2', name: 'สมชาย', role: 'Sale', status: 'Active' }, // duplicate display name!
  { id: 'u4', username: 'sale3', name: 'วิภา', role: 'Sale', status: 'Active' }, // 0 customers
  { id: 'u5', username: 'sale_old', name: 'อนุชา เก่า', role: 'Sale', status: 'Inactive' }, // has customers
  { id: 'u6', username: 'sale_gone', name: 'ลาออกแล้ว', role: 'Sale', status: 'Inactive' }, // 0 customers
  { id: 'u7', username: 'admin_old', name: 'อดีตแอดมิน', role: 'Admin', status: 'Inactive' }, // has customers
];

const sampleCustomers: Customer[] = [
  makeCustomer('c1', 'C-001', 'บริษัท กขค', 'sale1'),
  makeCustomer('c2', 'C-002', 'ร้าน กไก่ ฮาร์ดแวร์', 'SALE1'), // case-insensitive username match
  makeCustomer('c3', 'C-003', 'บริษัท สยามเครื่องมือ', 'sale2'),
  makeCustomer('c4', 'C-004', 'ร้านเก่า 1', 'sale_old'),
  makeCustomer('c5', 'C-005', 'ร้านเก่า 2', 'admin_old'),
  makeCustomer('c6', 'C-006', 'ลูกค้ายังไม่ระบุ 1', ''),
  makeCustomer('c7', 'C-007', 'ลูกค้ายังไม่ระบุ 2', undefined),
];

test('buildCustomerOwnerFilterOptions includes all, unassigned, every active Sale (even 0), and inactive users with remaining customers only', () => {
  const options = buildCustomerOwnerFilterOptions(sampleCustomers, sampleUsers);

  assert.equal(options[0].value, OWNER_FILTER_ALL);
  assert.equal(options[0].count, 7);

  assert.equal(options[1].value, OWNER_FILTER_UNASSIGNED);
  assert.equal(options[1].count, 2);

  const byValue = new Map(options.map((o) => [o.value, o]));

  // Active Sales (including sale3 with 0 customers)
  assert.equal(byValue.get('sale1')?.count, 2);
  assert.equal(byValue.get('sale1')?.inactive, false);
  assert.equal(byValue.get('sale2')?.count, 1);
  assert.equal(byValue.get('sale3')?.count, 0);
  assert.equal(byValue.get('sale3')?.inactive, false);

  // Active Admin excluded from owner dropdown
  assert.equal(byValue.has('admin1'), false);

  // Inactive users WITH remaining customers included & marked inactive
  assert.equal(byValue.get('sale_old')?.count, 1);
  assert.equal(byValue.get('sale_old')?.inactive, true);
  assert.equal(byValue.get('admin_old')?.count, 1);
  assert.equal(byValue.get('admin_old')?.inactive, true);

  // Inactive user with 0 customers excluded
  assert.equal(byValue.has('sale_gone'), false);

  // Active users come before inactive users
  const firstInactiveIdx = options.findIndex((o) => o.inactive);
  assert.ok(firstInactiveIdx > 1);
  assert.ok(options.slice(firstInactiveIdx).every((o) => o.inactive));
});

test('filterCustomersByOwner matches strictly by username (not display name) and handles unassigned & case-insensitivity', () => {
  // sale1 and sale2 share displayName "สมชาย"
  assert.deepEqual(
    filterCustomersByOwner(sampleCustomers, 'sale1').map((c) => c.id),
    ['c1', 'c2']
  );
  assert.deepEqual(
    filterCustomersByOwner(sampleCustomers, 'sale2').map((c) => c.id),
    ['c3']
  );
  // Searching by display name MUST NOT match
  assert.deepEqual(filterCustomersByOwner(sampleCustomers, 'สมชาย'), []);

  // Unassigned matches empty / undefined only
  assert.deepEqual(
    filterCustomersByOwner(sampleCustomers, OWNER_FILTER_UNASSIGNED).map((c) => c.id),
    ['c6', 'c7']
  );

  // All returns all customers
  assert.equal(filterCustomersByOwner(sampleCustomers, OWNER_FILTER_ALL).length, 7);

  // Inactive owner still filters properly
  assert.deepEqual(
    filterCustomersByOwner(sampleCustomers, 'sale_old').map((c) => c.id),
    ['c4']
  );
});

test('filterCustomersForOwnerAndSearch filters before pagination and supports select-all over filtered results only', () => {
  const manyCustomers: Customer[] = [];
  for (let i = 1; i <= 45; i++) {
    const owner = i <= 30 ? 'sale1' : 'sale2';
    manyCustomers.push(
      makeCustomer(`id-${i}`, `C-${String(i).padStart(3, '0')}`, `ร้านที่ ${i} ${i % 2 === 0 ? 'ฮาร์ดแวร์' : 'การช่าง'}`, owner)
    );
  }

  // Filter owner=sale2 -> 15 items; combined with search "ฮาร์ดแวร์" -> even items in 31..45 (32,34,36,38,40,42,44 = 7 items)
  const filtered = filterCustomersForOwnerAndSearch(manyCustomers, 'sale2', 'ฮาร์ดแวร์');
  assert.equal(filtered.length, 7);
  assert.ok(filtered.every((c) => c.ownerUsername === 'sale2'));

  // Pagination applies after owner + search filter
  const page1 = paginateItems(filtered, 1, 5);
  assert.equal(page1.totalItems, 7);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.pageItems.length, 5);
  assert.ok(page1.pageItems.every((c) => c.ownerUsername === 'sale2'));

  const page2 = paginateItems(filtered, 2, 5);
  assert.equal(page2.pageItems.length, 2);
});

test('empty state and selected option resolution work for active Sale with 0 customers', () => {
  const options = buildCustomerOwnerFilterOptions(sampleCustomers, sampleUsers);
  const sale3Opt = resolveSelectedOwnerOption(options, 'sale3', sampleUsers);
  assert.equal(sale3Opt?.username, 'sale3');
  assert.equal(sale3Opt?.count, 0);
  assert.equal(isOwnerFilterEmptyState('sale3'), true);
  assert.equal(isOwnerFilterEmptyState(OWNER_FILTER_ALL), false);
  assert.equal(isOwnerFilterEmptyState(OWNER_FILTER_UNASSIGNED), true);
});
