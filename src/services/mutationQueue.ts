export interface BackgroundMutationTask<T> {
  label: string;
  execute: () => Promise<T>;
  onSuccess?: (result: T) => void;
  onError?: (error: unknown) => void;
  maxRetries?: number;
}

export interface OfflineOutboxEntry {
  id: string;
  label: string;
  method: 'POST' | 'PUT' | 'DELETE';
  path: string;
  body: Record<string, unknown> | null;
  createdAt: string;
  retries?: number;
}

export const OFFLINE_OUTBOX_STORAGE_KEY = 'sskOfflineMutationOutboxV1';
const MAX_OUTBOX_ENTRIES = 50;

function hasSensitiveCredentialField(body: Record<string, unknown> | null): boolean {
  if (!body || typeof body !== 'object') return false;
  return 'password' in body && typeof body.password === 'string' && body.password.trim().length > 0;
}

export function loadOfflineOutbox(
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null
): OfflineOutboxEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is OfflineOutboxEntry =>
        Boolean(entry && typeof entry.id === 'string' && typeof entry.path === 'string' && typeof entry.method === 'string')
    );
  } catch {
    return [];
  }
}

export function saveOfflineOutbox(
  entries: OfflineOutboxEntry[],
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    const safeEntries = entries
      .filter((entry) => !hasSensitiveCredentialField(entry.body))
      .slice(-MAX_OUTBOX_ENTRIES);
    if (safeEntries.length === 0) {
      storage.removeItem(OFFLINE_OUTBOX_STORAGE_KEY);
    } else {
      storage.setItem(OFFLINE_OUTBOX_STORAGE_KEY, JSON.stringify(safeEntries));
    }
  } catch {
    // ignore storage quota errors
  }
}

type PendingChangeListener = (pendingCount: number) => void;

class ClientMutationQueue {
  private chain: Promise<void> = Promise.resolve();
  private pendingCount = 0;
  private listeners = new Set<PendingChangeListener>();
  private beforeUnloadAttached = false;

  public getPendingCount(): number {
    return this.pendingCount;
  }

  public hasPendingMutations(): boolean {
    return this.pendingCount > 0;
  }

  public subscribe(listener: PendingChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public persistOfflineEntry(
    entry: Omit<OfflineOutboxEntry, 'id' | 'createdAt'>,
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  ): OfflineOutboxEntry | null {
    if (hasSensitiveCredentialField(entry.body)) return null;
    const created: OfflineOutboxEntry = {
      ...entry,
      id: `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      retries: entry.retries ?? 0,
    };
    const existing = loadOfflineOutbox(storage);
    saveOfflineOutbox([...existing, created], storage);
    return created;
  }

  public removeOfflineEntry(
    id: string,
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  ): void {
    const next = loadOfflineOutbox(storage).filter((e) => e.id !== id);
    saveOfflineOutbox(next, storage);
  }

  public async replayOfflineOutbox(
    executor: (entry: OfflineOutboxEntry) => Promise<void>,
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  ): Promise<{ succeeded: number; remaining: number }> {
    const entries = loadOfflineOutbox(storage);
    if (entries.length === 0) return { succeeded: 0, remaining: 0 };
    const remaining: OfflineOutboxEntry[] = [];
    let succeeded = 0;
    for (const entry of entries) {
      try {
        await executor(entry);
        succeeded += 1;
      } catch (err) {
        if (this.isRetryableError(err) && (entry.retries ?? 0) < 5) {
          remaining.push({ ...entry, retries: (entry.retries ?? 0) + 1 });
        }
      }
    }
    saveOfflineOutbox(remaining, storage);
    return { succeeded, remaining: remaining.length };
  }

  private handleBeforeUnload = (event: BeforeUnloadEvent) => {
    if (this.pendingCount <= 0) return;
    event.preventDefault();
    event.returnValue = '';
  };

  private updateBeforeUnload(): void {
    if (typeof window === 'undefined') return;
    if (this.pendingCount > 0 && !this.beforeUnloadAttached) {
      window.addEventListener('beforeunload', this.handleBeforeUnload);
      this.beforeUnloadAttached = true;
    } else if (this.pendingCount === 0 && this.beforeUnloadAttached) {
      window.removeEventListener('beforeunload', this.handleBeforeUnload);
      this.beforeUnloadAttached = false;
    }
  }

  private notify(): void {
    this.updateBeforeUnload();
    for (const listener of this.listeners) {
      try {
        listener(this.pendingCount);
      } catch {
        // ignore listener errors
      }
    }
  }

  private isRetryableError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const status = (err as { status?: unknown }).status;
    if (status === 429 || status === 503 || status === 502 || status === 504) {
      return true;
    }
    const msg = err instanceof Error ? err.message : String(err);
    return /429|กำลังบันทึกข้อมูลอื่นอยู่|เครือข่าย|network/i.test(msg);
  }

  public enqueue<T>(task: BackgroundMutationTask<T>): Promise<void> {
    this.pendingCount += 1;
    this.notify();

    const maxRetries = Math.max(0, task.maxRetries ?? 2);
    const runTask = async () => {
      try {
        let lastErr: unknown;
        for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
          try {
            const result = await task.execute();
            task.onSuccess?.(result);
            return;
          } catch (err) {
            lastErr = err;
            if (attempt < maxRetries && this.isRetryableError(err)) {
              await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
              continue;
            }
            break;
          }
        }
        task.onError?.(lastErr);
      } finally {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
        this.notify();
      }
    };

    const next = this.chain.then(runTask, runTask);
    this.chain = next.catch(() => undefined);
    return next;
  }

  public async waitForIdle(): Promise<void> {
    await this.chain;
  }
}

export const clientMutationQueue = new ClientMutationQueue();
export { ClientMutationQueue };
