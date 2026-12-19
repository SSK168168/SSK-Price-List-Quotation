import { canViewBackorderRecords } from '../shared/backorderUtils.ts';
import type {
  BackorderRecord,
  CategoryRuleItem,
  Customer,
  Product,
  QuotationRecord,
  RealtimeNotification,
  SyncEntityHashes,
  UserRole,
} from '../shared/types.ts';

export const SNAPSHOT_CACHE_KEY = 'sskSnapshotCacheV1';
const SNAPSHOT_CACHE_VERSION = 1;
const MAX_CACHED_NOTIFICATIONS = 60;
const MAX_CACHE_BYTES = 2_500_000;

export interface CachedAppSnapshot {
  version: number;
  username: string;
  role: UserRole;
  savedAt: string;
  products: Product[];
  customers: Customer[];
  quotations: QuotationRecord[];
  backorders?: BackorderRecord[];
  categoryRules: CategoryRuleItem[];
  notifications: RealtimeNotification[];
  hashes?: SyncEntityHashes;
}

export function buildCachedSnapshot(params: {
  username: string;
  role: UserRole;
  products: Product[];
  customers: Customer[];
  quotations: QuotationRecord[];
  backorders?: BackorderRecord[];
  categoryRules: CategoryRuleItem[];
  notifications: RealtimeNotification[];
  hashes?: SyncEntityHashes;
  nowIso?: string;
}): CachedAppSnapshot {
  const snapshot: CachedAppSnapshot = {
    version: SNAPSHOT_CACHE_VERSION,
    username: params.username.trim().toLowerCase(),
    role: params.role,
    savedAt: params.nowIso || new Date().toISOString(),
    products: params.products,
    customers: params.customers,
    quotations: params.quotations,
    categoryRules: params.categoryRules,
    notifications: params.notifications.slice(0, MAX_CACHED_NOTIFICATIONS),
    hashes: params.hashes,
  };
  if (canViewBackorderRecords(params.role) && Array.isArray(params.backorders)) {
    snapshot.backorders = params.backorders;
  }
  return snapshot;
}

export function parseCachedSnapshot(
  raw: string | null | undefined,
  username: string | null | undefined,
  role: UserRole | null | undefined
): CachedAppSnapshot | null {
  if (!raw || !username || !role) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedAppSnapshot>;
    if (parsed.version !== SNAPSHOT_CACHE_VERSION) return null;
    if (String(parsed.username || '').toLowerCase() !== username.trim().toLowerCase()) {
      return null;
    }
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.customers)) {
      return null;
    }
    return {
      version: SNAPSHOT_CACHE_VERSION,
      username: username.trim().toLowerCase(),
      role,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      products: parsed.products,
      customers: parsed.customers,
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : [],
      backorders:
        canViewBackorderRecords(role) && Array.isArray(parsed.backorders)
          ? parsed.backorders
          : undefined,
      categoryRules: Array.isArray(parsed.categoryRules) ? parsed.categoryRules : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      hashes: parsed.hashes && typeof parsed.hashes === 'object' ? parsed.hashes : undefined,
    };
  } catch {
    return null;
  }
}

export function loadCachedSnapshot(
  username: string | null | undefined,
  role: UserRole | null | undefined
): CachedAppSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseCachedSnapshot(window.localStorage.getItem(SNAPSHOT_CACHE_KEY), username, role);
  } catch {
    return null;
  }
}

export function saveCachedSnapshot(snapshot: CachedAppSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const encoded = JSON.stringify(snapshot);
    if (encoded.length > MAX_CACHE_BYTES) {
      // Skip oversized cache writes instead of risking QuotaExceededError
      return;
    }
    window.localStorage.setItem(SNAPSHOT_CACHE_KEY, encoded);
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SNAPSHOT_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}
