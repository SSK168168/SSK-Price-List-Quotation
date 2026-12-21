import type { Customer } from './types';

export type CustomerSortMode = 'code' | 'name';

const THAI_ORDER = 'กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ';

function getThaiWeight(char: string): number {
  const idx = THAI_ORDER.indexOf(char);
  return idx === -1 ? 999 : idx;
}

export function compareThaiNames(a: string, b: string): number {
  const strA = String(a || '').trim();
  const strB = String(b || '').trim();
  const len = Math.max(strA.length, strB.length);
  for (let i = 0; i < len; i++) {
    const charA = strA[i] || '';
    const charB = strB[i] || '';
    if (charA === charB) continue;
    const wA = getThaiWeight(charA);
    const wB = getThaiWeight(charB);
    if (wA !== wB) return wA - wB;
    const cmp = charA.localeCompare(charB);
    if (cmp !== 0) return cmp;
  }
  return 0;
}

export function sortCustomers(
  customers: Customer[],
  mode: CustomerSortMode = 'code'
): Customer[] {
  return [...customers].sort((a, b) => {
    if (mode === 'code') {
      const codeA = String(a.code || '').trim();
      const codeB = String(b.code || '').trim();
      const cmp = codeA.localeCompare(codeB, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmp !== 0) return cmp;
      return compareThaiNames(a.name, b.name);
    } else {
      const cmpName = compareThaiNames(a.name, b.name);
      if (cmpName !== 0) return cmpName;
      const codeA = String(a.code || '').trim();
      const codeB = String(b.code || '').trim();
      return codeA.localeCompare(codeB, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    }
  });
}

export function findMatchingCustomer(
  customers: readonly Customer[],
  customerId?: string,
  customerName?: string
): Customer | undefined {
  const code = String(customerId || '').trim().toLowerCase();
  if (code) {
    const byCode = customers.find(
      (c) => String(c.code || '').trim().toLowerCase() === code
    );
    if (byCode) return byCode;
  }
  const name = String(customerName || '').trim().toLowerCase();
  if (name) {
    const byName = customers.find(
      (c) => String(c.name || '').trim().toLowerCase() === name
    );
    if (byName) return byName;
  }
  return undefined;
}

export function normalizeCustomerBranch(value?: string | null): string {
  return String(value ?? '').trim();
}

