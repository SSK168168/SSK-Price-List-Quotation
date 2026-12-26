import { normalizeOwnerKey } from './ownershipRules.ts';
import type { AssignableUserOption, Customer, UserRole } from './types.ts';

export const OWNER_FILTER_ALL = 'all';
export const OWNER_FILTER_UNASSIGNED = '__unassigned__';

export type CustomerOwnerFilterValue =
  | typeof OWNER_FILTER_ALL
  | typeof OWNER_FILTER_UNASSIGNED
  | string;

export interface CustomerOwnerFilterOption {
  value: CustomerOwnerFilterValue;
  kind: 'all' | 'unassigned' | 'user';
  label: string;
  username?: string;
  displayName?: string;
  role?: UserRole;
  inactive: boolean;
  count: number;
}

export function normalizeCustomerOwnerFilter(raw: unknown): CustomerOwnerFilterValue {
  const clean = String(raw ?? '').trim();
  if (!clean) return OWNER_FILTER_ALL;
  const lower = clean.toLowerCase();
  if (lower === OWNER_FILTER_ALL) return OWNER_FILTER_ALL;
  if (lower === OWNER_FILTER_UNASSIGNED) return OWNER_FILTER_UNASSIGNED;
  return clean;
}

export function isOwnerFilterActive(filter: CustomerOwnerFilterValue): boolean {
  return normalizeCustomerOwnerFilter(filter) !== OWNER_FILTER_ALL;
}

export function filterCustomersByOwner(
  customers: readonly Customer[],
  ownerFilter: CustomerOwnerFilterValue
): Customer[] {
  const normalized = normalizeCustomerOwnerFilter(ownerFilter);
  if (normalized === OWNER_FILTER_ALL) return [...customers];
  if (normalized === OWNER_FILTER_UNASSIGNED) {
    return customers.filter((c) => !normalizeOwnerKey(c.ownerUsername));
  }
  const targetKey = normalizeOwnerKey(normalized);
  return customers.filter((c) => normalizeOwnerKey(c.ownerUsername) === targetKey);
}

export function filterCustomersBySearch(
  customers: readonly Customer[],
  searchQuery: string
): Customer[] {
  const kw = String(searchQuery ?? '').toLowerCase().trim();
  if (!kw) return [...customers];
  return customers.filter(
    (c) =>
      c.code.toLowerCase().includes(kw) ||
      c.name.toLowerCase().includes(kw) ||
      (c.branch || '').toLowerCase().includes(kw) ||
      c.phone.toLowerCase().includes(kw) ||
      c.taxId.toLowerCase().includes(kw)
  );
}

export function filterCustomersForOwnerAndSearch(
  customers: readonly Customer[],
  ownerFilter: CustomerOwnerFilterValue,
  searchQuery: string
): Customer[] {
  return filterCustomersBySearch(filterCustomersByOwner(customers, ownerFilter), searchQuery);
}

export function formatOwnerUserLabel(user: Pick<AssignableUserOption, 'username' | 'name'>): string {
  const username = String(user.username ?? '').trim();
  const displayName = String(user.name ?? '').trim();
  if (displayName && displayName.toLowerCase() !== username.toLowerCase()) {
    return `${displayName} (${username})`;
  }
  return username;
}

export function buildCustomerOwnerFilterOptions(
  customers: readonly Customer[],
  assignableUsers: readonly AssignableUserOption[]
): CustomerOwnerFilterOption[] {
  const countByOwner = new Map<string, number>();
  let unassignedCount = 0;

  for (const c of customers) {
    const key = normalizeOwnerKey(c.ownerUsername);
    if (!key) {
      unassignedCount += 1;
      continue;
    }
    countByOwner.set(key, (countByOwner.get(key) ?? 0) + 1);
  }

  const userOptions: CustomerOwnerFilterOption[] = [];
  const seenKeys = new Set<string>();

  for (const u of assignableUsers) {
    const username = String(u.username ?? '').trim();
    const key = normalizeOwnerKey(username);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const count = countByOwner.get(key) ?? 0;
    const isInactive = u.status === 'Inactive';
    const isActiveSale = u.role === 'Sale' && !isInactive;
    const shouldInclude = isActiveSale || (isInactive && count > 0);
    if (!shouldInclude) continue;

    userOptions.push({
      value: username,
      kind: 'user',
      label: formatOwnerUserLabel(u),
      username,
      displayName: String(u.name ?? '').trim() || username,
      role: u.role,
      inactive: isInactive,
      count,
    });
  }

  userOptions.sort((a, b) => {
    if (a.inactive !== b.inactive) return a.inactive ? 1 : -1;
    return a.label.localeCompare(b.label, 'th');
  });

  return [
    {
      value: OWNER_FILTER_ALL,
      kind: 'all',
      label: 'ทั้งหมด',
      inactive: false,
      count: customers.length,
    },
    {
      value: OWNER_FILTER_UNASSIGNED,
      kind: 'unassigned',
      label: 'ยังไม่ระบุ',
      inactive: false,
      count: unassignedCount,
    },
    ...userOptions,
  ];
}

export function resolveSelectedOwnerOption(
  options: readonly CustomerOwnerFilterOption[],
  selectedValue: CustomerOwnerFilterValue,
  assignableUsers: readonly AssignableUserOption[] = []
): CustomerOwnerFilterOption | null {
  const normalized = normalizeCustomerOwnerFilter(selectedValue);
  if (normalized === OWNER_FILTER_ALL || normalized === OWNER_FILTER_UNASSIGNED) {
    return options.find((o) => o.value === normalized) ?? null;
  }
  const targetKey = normalizeOwnerKey(normalized);
  const foundInOptions = options.find(
    (o) => o.kind === 'user' && normalizeOwnerKey(o.username ?? o.value) === targetKey
  );
  if (foundInOptions) return foundInOptions;

  const foundUser = assignableUsers.find((u) => normalizeOwnerKey(u.username) === targetKey);
  if (foundUser) {
    return {
      value: foundUser.username.trim(),
      kind: 'user',
      label: formatOwnerUserLabel(foundUser),
      username: foundUser.username.trim(),
      displayName: foundUser.name.trim() || foundUser.username.trim(),
      role: foundUser.role,
      inactive: foundUser.status === 'Inactive',
      count: 0,
    };
  }

  return {
    value: normalized,
    kind: 'user',
    label: normalized,
    username: normalized,
    displayName: normalized,
    inactive: false,
    count: 0,
  };
}

export function isOwnerFilterEmptyState(ownerFilter: CustomerOwnerFilterValue): boolean {
  return isOwnerFilterActive(ownerFilter);
}
