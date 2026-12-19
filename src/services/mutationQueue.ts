export interface BackgroundMutationTask<T> {
  label: string;
  execute: () => Promise<T>;
  onSuccess?: (result: T) => void;
  onError?: (error: unknown) => void;
  maxRetries?: number;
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
