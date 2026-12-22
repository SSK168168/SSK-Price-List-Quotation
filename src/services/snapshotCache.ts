import { canViewBackorderRecords } from '../shared/backorderUtils.ts';
import { canViewAuditLogs } from '../shared/auditLog.ts';
import type {
  AuditLogEntry,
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
const MAX_CACHED_AUDIT_LOGS = 20000;
const MAX_LOCALSTORAGE_AUDIT_LOGS = 200;
const MAX_CACHE_BYTES = 4_500_000;
const IDB_NAME = 'sskSnapshotDB';
const IDB_STORE = 'snapshots';
const IDB_VERSION = 1;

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
  auditLogs?: AuditLogEntry[];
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
  auditLogs?: AuditLogEntry[];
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
  if (canViewAuditLogs(params.role) && Array.isArray(params.auditLogs)) {
    snapshot.auditLogs = params.auditLogs.slice(0, MAX_CACHED_AUDIT_LOGS);
  }
  return snapshot;
}

export function normalizeCachedSnapshotObject(
  parsed: Partial<CachedAppSnapshot> | null | undefined,
  username: string | null | undefined,
  role: UserRole | null | undefined
): CachedAppSnapshot | null {
  if (!parsed || !username || !role) return null;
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
    auditLogs:
      canViewAuditLogs(role) && Array.isArray(parsed.auditLogs)
        ? parsed.auditLogs
        : undefined,
    hashes: parsed.hashes && typeof parsed.hashes === 'object' ? parsed.hashes : undefined,
  };
}

export function parseCachedSnapshot(
  raw: string | null | undefined,
  username: string | null | undefined,
  role: UserRole | null | undefined
): CachedAppSnapshot | null {
  if (!raw || !username || !role) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedAppSnapshot>;
    return normalizeCachedSnapshotObject(parsed, username, role);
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

function openSnapshotDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadCachedSnapshotAsync(
  username: string | null | undefined,
  role: UserRole | null | undefined
): Promise<CachedAppSnapshot | null> {
  const syncCached = loadCachedSnapshot(username, role);
  if (syncCached) return syncCached;
  if (!username || !role) return null;
  const db = await openSnapshotDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(SNAPSHOT_CACHE_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(normalizeCachedSnapshotObject(req.result as Partial<CachedAppSnapshot>, username, role));
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export function saveCachedSnapshot(snapshot: CachedAppSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    let encoded = JSON.stringify(snapshot);
    if (encoded.length > MAX_CACHE_BYTES && Array.isArray(snapshot.auditLogs)) {
      encoded = JSON.stringify({
        ...snapshot,
        auditLogs: snapshot.auditLogs.slice(0, MAX_LOCALSTORAGE_AUDIT_LOGS),
      });
    }
    if (encoded.length > MAX_CACHE_BYTES) {
      return;
    }
    window.localStorage.setItem(SNAPSHOT_CACHE_KEY, encoded);
  } catch {
    // ignore storage quota errors
  }
}

export async function saveCachedSnapshotAsync(snapshot: CachedAppSnapshot): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openSnapshotDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(snapshot, SNAPSHOT_CACHE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
    // Keep localStorage clean so synchronous boot never hits quota limits
    try {
      window.localStorage.removeItem(SNAPSHOT_CACHE_KEY);
    } catch {
      // ignore
    }
    return;
  }
  saveCachedSnapshot(snapshot);
}

export function clearCachedSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SNAPSHOT_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
  void openSnapshotDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(SNAPSHOT_CACHE_KEY);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
    }
  });
}
