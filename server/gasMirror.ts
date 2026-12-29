import { resolveGasMirrorSecret } from './gasPushSecret.ts';
import { DEFAULT_GAS_WEB_APP_URL } from '../src/shared/defaultGasConfig.ts';
import { normalizeGasExecUrl } from '../src/shared/pwaHelpers.ts';
import type {
  AuditLogEntry,
  BackorderRecord,
  CategoryRuleItem,
  Customer,
  Product,
  QuotationRecord,
  RealtimeNotification,
  SheetsSyncConfig,
  SyncEntityHashes,
  UserAccount,
} from '../src/shared/types.ts';

export interface MirrorStoreAdapter {
  getUsersForAdmin: () => UserAccount[];
  upsertSyncedUser: (user: UserAccount) => boolean;
  applyRemoteMirrorSnapshot: (params: {
    products?: Product[];
    customers?: Customer[];
    quotations?: QuotationRecord[];
    backorders?: BackorderRecord[];
    categoryRules?: CategoryRuleItem[];
    users?: UserAccount[];
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
  }) => {
    changed: boolean;
    productsUpdated: boolean;
    customersUpdated: boolean;
    quotationsUpdated: boolean;
    backordersUpdated: boolean;
    categoryRulesUpdated: boolean;
    usersUpdated: boolean;
    notificationsUpdated: boolean;
    auditLogsUpdated: boolean;
    sheetsConfigUpdated: boolean;
  };
}

export interface QueuedMirrorMutation {
  method: 'POST' | 'PUT' | 'DELETE';
  path: string;
  body: Record<string, unknown> | null;
  username: string;
  label: string;
  retries?: number;
}

interface GasSyncResponsePayload {
  success?: boolean;
  status?: number;
  message?: string;
  conflict?: boolean;
  nextQuoteNumber?: string;
  user?: UserAccount;
  sessionToken?: string;
  sessionExpiresAt?: string;
  products?: Product[];
  productsUnchanged?: boolean;
  customers?: Customer[];
  customersUnchanged?: boolean;
  quotations?: QuotationRecord[];
  quotationsUnchanged?: boolean;
  backorders?: BackorderRecord[];
  backordersUnchanged?: boolean;
  categoryRules?: CategoryRuleItem[];
  categoryRulesUnchanged?: boolean;
  users?: UserAccount[];
  usersUnchanged?: boolean;
  notifications?: RealtimeNotification[];
  notificationsUnchanged?: boolean;
  auditLogs?: AuditLogEntry[];
  auditLogsUnchanged?: boolean;
  sheetsConfig?: SheetsSyncConfig | null;
  hashes?: SyncEntityHashes;
}

export function resolveServerGasUrl(): string | null {
  const fromEnv = String(process.env.GAS_WEB_APP_URL || process.env.VITE_GAS_WEB_APP_URL || '').trim();
  if (fromEnv.toLowerCase() === 'none' || fromEnv.toLowerCase() === 'off') {
    return null;
  }
  return normalizeGasExecUrl(fromEnv || DEFAULT_GAS_WEB_APP_URL);
}

export class GasMirrorService {
  private readonly gasUrl: string | null;
  private readonly store: MirrorStoreAdapter;
  private readonly isServiceAccountConfigured: () => boolean;
  private readonly fetchFn: typeof fetch;
  private readonly onSnapshotApplied?: (applied: ReturnType<MirrorStoreAdapter['applyRemoteMirrorSnapshot']>) => void;
  private readonly onMutationConflict?: (info: { label: string; message: string; nextQuoteNumber?: string }) => void;

  private knownHashes: SyncEntityHashes = {};
  private hasCompletedInitialPull = false;
  private pullInFlight: Promise<boolean> | null = null;
  private pendingMutations: QueuedMirrorMutation[] = [];
  private processingQueue = false;
  private mutatedDuringPull = false;
  private lastPullError: string | null = null;
  private lastPullAt: string | null = null;
  private queueListeners: Array<() => void> = [];
  private gasSessionTokens = new Map<string, { token: string; expiresAtMs: number }>();
  private readonly mirrorSecret: string;

  constructor(params: {
    gasUrl?: string | null;
    store: MirrorStoreAdapter;
    isServiceAccountConfigured: () => boolean;
    fetchFn?: typeof fetch;
    onSnapshotApplied?: (applied: ReturnType<MirrorStoreAdapter['applyRemoteMirrorSnapshot']>) => void;
    onMutationConflict?: (info: { label: string; message: string; nextQuoteNumber?: string }) => void;
  }) {
    this.gasUrl = params.gasUrl !== undefined ? normalizeGasExecUrl(params.gasUrl) : resolveServerGasUrl();
    this.store = params.store;
    this.isServiceAccountConfigured = params.isServiceAccountConfigured;
    this.fetchFn = params.fetchFn ?? fetch;
    this.onSnapshotApplied = params.onSnapshotApplied;
    this.onMutationConflict = params.onMutationConflict;
    this.mirrorSecret = String(
      process.env.GAS_MIRROR_SECRET || resolveGasMirrorSecret() || ''
    ).trim();
  }

  public isEnabled(): boolean {
    return Boolean(this.gasUrl) && !this.isServiceAccountConfigured();
  }

  public getStatus() {
    return {
      enabled: this.isEnabled(),
      gasUrl: this.gasUrl,
      hasCompletedInitialPull: this.hasCompletedInitialPull,
      pendingMutationCount: this.pendingMutations.length,
      processingQueue: this.processingQueue,
      lastPullAt: this.lastPullAt,
      lastPullError: this.lastPullError,
    };
  }

  public hasPendingMutations(): boolean {
    return this.pendingMutations.length > 0 || this.processingQueue;
  }

  public async waitForMutationQueueIdle(): Promise<void> {
    if (!this.hasPendingMutations()) return;
    await new Promise<void>((resolve) => {
      this.queueListeners.push(resolve);
    });
  }

  private notifyQueueIdleIfDone(): void {
    if (!this.hasPendingMutations() && this.queueListeners.length > 0) {
      const listeners = this.queueListeners.splice(0, this.queueListeners.length);
      for (const resolve of listeners) {
        resolve();
      }
    }
  }

  private async dispatchToGas(payload: {
    method: string;
    path: string;
    body: Record<string, unknown> | null;
    username: string;
  }): Promise<GasSyncResponsePayload> {
    if (!this.gasUrl) {
      throw new Error('GAS Web App URL is not configured');
    }
    const cachedSession = payload.username
      ? this.gasSessionTokens.get(payload.username.trim().toLowerCase())
      : undefined;
    const activeToken =
      cachedSession && cachedSession.expiresAtMs > Date.now() + 30_000
        ? cachedSession.token
        : undefined;
    const res = await this.fetchFn(this.gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        ...payload,
        ...(activeToken ? { sessionToken: activeToken } : {}),
        ...(this.mirrorSecret ? { mirrorSecret: this.mirrorSecret } : {}),
        clientId: 'express-mirror',
      }),
      redirect: 'follow',
    });
    const text = await res.text();
    const trimmed = text.trim();
    if (
      trimmed.toLowerCase().startsWith('<!doctype') ||
      trimmed.toLowerCase().startsWith('<html')
    ) {
      throw new Error('GAS Web App returned HTML instead of JSON');
    }
    return JSON.parse(trimmed) as GasSyncResponsePayload;
  }

  private pickPullActorCandidates(preferredUsername?: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const addCandidate = (uname: string | undefined | null) => {
      const clean = String(uname || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    };

    if (preferredUsername) {
      addCandidate(preferredUsername);
    }
    const users = this.store.getUsersForAdmin();
    for (const u of users) {
      if (u.status === 'Active' && u.role === 'Super Admin') {
        addCandidate(u.username);
      }
    }
    for (const u of users) {
      if (u.status === 'Active' && u.role === 'Admin') {
        addCandidate(u.username);
      }
    }
    for (const u of users) {
      if (u.status === 'Active') {
        addCandidate(u.username);
      }
    }
    addCandidate('admin');
    return out;
  }

  public async pullNow(preferredUsername?: string, fresh = false): Promise<boolean> {
    if (!this.isEnabled()) return false;
    if (!fresh && this.hasPendingMutations()) {
      return false;
    }
    if (this.pullInFlight) {
      return this.pullInFlight;
    }

    const runPull = async (): Promise<boolean> => {
      this.mutatedDuringPull = false;
      const candidates = this.pickPullActorCandidates(preferredUsername);
      const useKnownHashes =
        !fresh &&
        this.hasCompletedInitialPull &&
        Object.keys(this.knownHashes).length > 0;

      let response: GasSyncResponsePayload | null = null;
      let lastErr: string | null = null;

      for (const candidate of candidates) {
        try {
          const res = await this.dispatchToGas({
            method: 'GET',
            path: fresh ? '/api/sync?fresh=1' : '/api/sync',
            body: useKnownHashes ? { fresh: false, knownHashes: this.knownHashes } : null,
            username: candidate,
          });
          if (res && res.success !== false) {
            response = res;
            break;
          }
          if (res?.status === 401) {
            lastErr = res.message || `Unauthorized actor: ${candidate}`;
            continue;
          }
          lastErr = res?.message || 'GAS sync error';
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          break;
        }
      }

      if (!response) {
        this.lastPullError = lastErr;
        return false;
      }

      this.lastPullAt = new Date().toISOString();
      this.lastPullError = null;
      this.hasCompletedInitialPull = true;

      if (this.hasPendingMutations() || this.mutatedDuringPull) {
        // Local mutations happened while GAS pull was in flight; keep local optimistic state and let queue finish
        return false;
      }

      if (response.hashes && typeof response.hashes === 'object') {
        this.knownHashes = { ...this.knownHashes, ...response.hashes };
      }

      const applied = this.store.applyRemoteMirrorSnapshot({
        products:
          !response.productsUnchanged && Array.isArray(response.products)
            ? response.products
            : undefined,
        customers:
          !response.customersUnchanged && Array.isArray(response.customers)
            ? response.customers
            : undefined,
        quotations:
          !response.quotationsUnchanged && Array.isArray(response.quotations)
            ? response.quotations
            : undefined,
        backorders:
          !response.backordersUnchanged && Array.isArray(response.backorders)
            ? response.backorders
            : undefined,
        categoryRules:
          !response.categoryRulesUnchanged && Array.isArray(response.categoryRules)
            ? response.categoryRules
            : undefined,
        users:
          !response.usersUnchanged && Array.isArray(response.users)
            ? response.users
            : undefined,
        notifications:
          !response.notificationsUnchanged && Array.isArray(response.notifications)
            ? response.notifications
            : undefined,
        auditLogs:
          !response.auditLogsUnchanged && Array.isArray(response.auditLogs)
            ? response.auditLogs
            : undefined,
        sheetsConfig:
          response.sheetsConfig !== undefined ? response.sheetsConfig : undefined,
      });

      if (applied.changed) {
        this.onSnapshotApplied?.(applied);
      }
      return true;
    };

    this.pullInFlight = runPull().finally(() => {
      this.pullInFlight = null;
    });
    return this.pullInFlight;
  }

  public async verifyLoginWithGas(
    username: string,
    password: string
  ): Promise<{ success: true; user: UserAccount } | { success: false; message: string }> {
    if (!this.isEnabled()) {
      return { success: false, message: 'ไม่เปิดใช้งาน GAS Mirror' };
    }
    try {
      const res = await this.dispatchToGas({
        method: 'POST',
        path: '/api/auth/login',
        body: { username, password },
        username: '',
      });
      if (res && res.success && res.user) {
        if (typeof res.sessionToken === 'string' && res.sessionToken.trim()) {
          const parsedExp = res.sessionExpiresAt ? Date.parse(res.sessionExpiresAt) : NaN;
          this.gasSessionTokens.set(res.user.username.trim().toLowerCase(), {
            token: res.sessionToken.trim(),
            expiresAtMs: Number.isFinite(parsedExp) ? parsedExp : Date.now() + 6 * 60 * 60 * 1000,
          });
        }
        this.store.upsertSyncedUser({
          ...res.user,
          password,
        });
        // Trigger background pull under this authenticated user (non-blocking)
        void this.pullNow(res.user.username, false);
        return { success: true, user: res.user };
      }
      return {
        success: false,
        message: res?.message || 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง',
      };
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบบัญชีกับ Google Sheets ได้',
      };
    }
  }

  public enqueueMutation(mutation: QueuedMirrorMutation): void {
    if (!this.isEnabled()) return;
    this.mutatedDuringPull = true;
    this.pendingMutations.push(mutation);
    if (!this.processingQueue) {
      void this.drainMutationQueue();
    }
  }

  private async drainMutationQueue(): Promise<void> {
    if (this.processingQueue) return;
    this.processingQueue = true;
    try {
      while (this.pendingMutations.length > 0) {
        const next = this.pendingMutations[0];
        let succeeded = false;
        let skippedLocalActor = false;
        let lastErrMsg = '';
        let conflictInfo: { message: string; nextQuoteNumber?: string } | null = null;
        const isPerUserReadState =
          next.path === '/api/notifications/read-all' ||
          /^\/api\/notifications\/[^/]+\/read$/.test(next.path);

        const userObj = this.store.getUsersForAdmin().find(u => u.username.toLowerCase() === next.username.toLowerCase());
        const isAdminOrSuperAdmin = !userObj || userObj.role === 'Admin' || userObj.role === 'Super Admin' || next.username === 'admin';
        const actorCandidates = isPerUserReadState || !isAdminOrSuperAdmin
          ? [next.username]
          : this.pickPullActorCandidates(next.username);
        let candidateIdx = 0;

        for (let attempt = 0; attempt < Math.max(3, actorCandidates.length + 1); attempt += 1) {
          const activeUsername = actorCandidates[candidateIdx] ?? next.username;
          try {
            const res = await this.dispatchToGas({
              method: next.method,
              path: next.path,
              body: next.body,
              username: activeUsername,
            });
            if (res && res.success !== false) {
              if (res.hashes && typeof res.hashes === 'object') {
                this.knownHashes = { ...this.knownHashes, ...res.hashes };
              }
              if (res.sheetsConfig !== undefined) {
                this.store.applyRemoteMirrorSnapshot({ sheetsConfig: res.sheetsConfig });
              }
              succeeded = true;
              break;
            }
            if (res?.status === 409 || res?.conflict) {
              conflictInfo = {
                message: res.message || 'ข้อมูลขัดแย้งกับรายการใน Google Sheets',
                nextQuoteNumber: res.nextQuoteNumber,
              };
              break;
            }
            if (res?.status === 401) {
              if (isPerUserReadState) {
                skippedLocalActor = true;
                break;
              }
              if (candidateIdx + 1 < actorCandidates.length) {
                candidateIdx += 1;
                continue;
              }
              lastErrMsg = res.message || `GAS error (401)`;
              break;
            }
            if (res?.status === 429 && attempt < 2) {
              await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
              continue;
            }
            lastErrMsg = res?.message || `GAS error (${res?.status || 400})`;
            break;
          } catch (err) {
            lastErrMsg = err instanceof Error ? err.message : String(err);
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            } else {
              break;
            }
          }
        }

        if (succeeded || skippedLocalActor || conflictInfo) {
          this.pendingMutations.shift();
          if (conflictInfo) {
            this.onMutationConflict?.({
              label: next.label,
              message: conflictInfo.message,
              nextQuoteNumber: conflictInfo.nextQuoteNumber,
            });
          }
        } else {
          next.retries = (next.retries || 0) + 1;
          if (next.retries >= 5) {
            this.pendingMutations.shift();
            this.lastPullError = `Mutation sync (${next.label}) dropped after 5 retries: ${lastErrMsg}`;
            console.warn('[GasMirror] Dropping mutation after max retries:', next.label, lastErrMsg);
          } else {
            this.pendingMutations.shift();
            this.pendingMutations.push(next);
            await new Promise((r) => setTimeout(r, 2000 * (next.retries || 1)));
          }
        }
      }
    } finally {
      this.processingQueue = false;
      this.notifyQueueIdleIfDone();
    }
  }
}
