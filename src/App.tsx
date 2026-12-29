import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { AppShell } from './components/AppShell';
import type { BackorderDraft } from './components/BackorderEntryPage';
import { ConfirmDialog, type DialogState } from './components/ConfirmDialog';
import { HomePage } from './components/HomePage';
import { LoginView } from './components/LoginView';
import {
  NotificationDrawer,
  NotificationToasts,
} from './components/NotificationCenter';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PageLoadingSkeleton } from './components/PageLoadingSkeleton';
import type { QuotationDraft } from './components/QuotationPage';
import { UndoToastStack } from './components/UndoToastStack';
import {
  mergeBackordersPreservingOmittedImages,
  sanitizeBackorderImages,
} from './shared/imageUpload';

const ProductsPage = lazy(() =>
  import('./components/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const QuotationPage = lazy(() =>
  import('./components/QuotationPage').then((m) => ({ default: m.QuotationPage }))
);
const HistoryPage = lazy(() =>
  import('./components/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const CustomersPage = lazy(() =>
  import('./components/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const BackorderEntryPage = lazy(() =>
  import('./components/BackorderEntryPage').then((m) => ({ default: m.BackorderEntryPage }))
);
const BackorderRecordsPage = lazy(() =>
  import('./components/BackorderRecordsPage').then((m) => ({ default: m.BackorderRecordsPage }))
);
const UsersPage = lazy(() =>
  import('./components/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const AuditLogPage = lazy(() =>
  import('./components/AuditLogPage').then((m) => ({ default: m.AuditLogPage }))
);
const GuidePage = lazy(() =>
  import('./components/GuidePage').then((m) => ({ default: m.GuidePage }))
);
const GoogleSheetsModal = lazy(() =>
  import('./components/GoogleSheetsModal').then((m) => ({ default: m.GoogleSheetsModal }))
);
import {
  ApiRequestError,
  bulkAssignCustomerOwnersRequest,
  clearNotificationsRequest,
  connectGoogleSheetRequest,
  createGoogleSheetRequest,
  createProductRequest,
  deleteBackorderRequest,
  deleteCustomerRequest,
  deleteNotificationRequest,
  deleteProductRequest,
  deleteQuotationRequest,
  deleteUserRequest,
  deleteAuditLogsRequest,
  deleteSingleAuditLogRequest,
  disconnectGoogleSheetRequest,
  fetchAuditLogsRequest,
  fetchNextQuoteNumber,
  fetchSyncQueueStatus,
  fetchSyncSnapshot,
  fetchUsersRequest,
  importProductsCsvRequest,
  inspectGoogleSheetRequest,
  logoutRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
  pullFromGoogleSheetsRequest,
  pushToGoogleSheetsRequest,
  retrySyncDeadLetters,
  saveBackorderRequest,
  saveQuotationRequest,
  saveUserRequest,
  updateProductRequest,
  updateSheetsSettingsRequest,
  upsertCustomerRequest,
  type SyncSnapshotResponse,
} from './services/api';
import {
  clearSessionToken,
  getSessionToken,
  setSessionToken,
} from './services/sessionAuth';
import {
  deleteFallbackBackorder,
  loadFallbackBackorders,
  mergeBackordersWithFallback,
} from './services/backorderLocalFallback';
import {
  shouldUseGasTransport,
  shouldUseOptimisticBackgroundSave,
  waitForExpressBackendProbe,
} from './services/backendRouter';
import { syncRemoteGasUrlFromWindowSearch } from './services/gasBridge';
import { clientMutationQueue } from './services/mutationQueue';
import {
  getGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  invalidateGoogleAccessToken,
} from './services/googleAuth';
import {
  dispatchPushNotification,
  ensurePushSubscription,
  persistPushSubscriptionJson,
  registerAppServiceWorker,
  removePushSubscription,
  syncPushBadgeState,
  syncPushServerUrlFromSync,
} from './services/pushClient';
import {
  buildCachedSnapshot,
  clearCachedSnapshot,
  loadCachedSnapshot,
  loadCachedSnapshotAsync,
  saveCachedSnapshotAsync,
} from './services/snapshotCache';
import {
  broadcastRealtimeAlert,
  clearServiceWorkerBadge,
  deleteProductRowFromSupabase,
  notifyServiceWorkerAlert,
  shouldSkipSelfActor,
  subscribeSupabaseLiveAlerts,
  syncProductRowToSupabase,
  syncServiceWorkerBadge,
  type SupabaseRealtimeStatus,
} from './services/supabaseRealtime';
import { useLanguage } from './contexts/LanguageContext';
import {
  buildBackorderId,
  canAccessBackorders,
  canViewBackorderRecords,
  computeBackorderGrandTotal,
  getTodayIsoDate,
  toIsoDateInputValue,
} from './shared/backorderUtils';
import { canDeleteAuditLogs, canViewAuditLogs } from './shared/auditLog';
import {
  canAssignCustomerOwners,
  canDeleteNotificationsRole,
  doesRecordBelongToCustomer,
  normalizeOwnerKey,
} from './shared/ownershipRules';
import {
  syncCustomerFieldsToQuotation,
  type CustomerQuotationSyncMode,
} from './shared/customerQuotationSync';
import { resolvePublicAssetUrl } from './shared/gasRemoteHelpers';
import { getLocale, type Language } from './shared/i18n';
import {
  computeUnreadCount,
  deleteNotificationOptimistic,
  extractNewUnreadNotifications,
  formatDocumentTitleWithBadge,
  markNotificationsReadOptimistic,
  resolveNotificationNavigationTarget,
  shouldSkipDuplicatePgAlert,
  syncAppBadgeSafe,
  type NotificationFocusTarget,
} from './shared/notificationHelpers';
import {
  calculateQuotationTotals,
  createQuotationItemFromProduct,
  detectCategoryCode,
  getNextQuoteNumber,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeRoleName,
  normalizeValidDaysValue,
  resolveSalesContactForUser,
  resolveSalesPhoneForUser,
} from './shared/quotationMath';
import { getInitialPromoPackQty } from './shared/promoHint'; // [PROMO_HINT]
import {
  buildBackorderDraftFieldsFromSelection,
  buildQuotationDraftFieldsFromSelection,
  mergeQuotationsPreservingOmittedInternalNote,
  type SelectedCopyItem,
} from './shared/quotationHistoryHelpers';
import {
  clearQuotationDraftFromStorage,
  hasMeaningfulQuotationDraft,
  loadQuotationDraftFromStorage,
  saveQuotationDraftToStorage,
} from './shared/quotationDraftHelpers';
import { upsertQuotationList } from './shared/pwaHelpers';
import {
  insertItemAtIndex,
  removeItemWithSnapshot,
  type UndoToastItem,
} from './shared/undoHelpers';
import {
  buildAppHistoryState,
  buildSafeHashUrl,
  clearAllBackOverlays,
  createPageStack,
  hasBackOverlays,
  isAppHistoryState,
  popTopBackOverlay,
  pushPageToStack,
  resolvePopNavigation,
  resolveProductCategoryFilterOnNavigation,
} from './shared/historyBack';
import { useBackHandler } from './hooks/useBackHandler';
import type {
  ActiveUserPresence,
  AssignableUserOption,
  AuditLogEntry,
  BackorderRecord,
  CategoryRuleItem,
  Customer,
  PageId,
  Product,
  QuotationRecord,
  RealtimeNotification,
  ServerWsMessage,
  ServiceAccountPublicStatus,
  SheetsSyncConfig,
  SheetsTabMapping,
  SyncEntityHashes,
  UserAccount,
  UserStatus,
} from './shared/types';

syncRemoteGasUrlFromWindowSearch();

function createBlankDraft(
  quoteNumber = '',
  lang: Language = 'th',
  salesContact = '',
  salesPhone = ''
): QuotationDraft {
  const today = new Date().toLocaleDateString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return {
    quoteNumber: quoteNumber || getNextQuoteNumber([]),
    date: today,
    customerId: '',
    customerName: '',
    customerBranch: '',
    customerAddress: '',
    customerTaxId: '',
    customerContact: '',
    customerShipping: '',
    validDays: '30',
    paymentTerm: '30',
    salesContact,
    salesPhone,
    note: '',
    internalNote: '',
    includeVat: false,
    items: [],
  };
}

function createBlankBackorderDraft(prefill?: {
  customerId?: string;
  customerName?: string;
  customerBranch?: string;
  customerAddress?: string;
  customerShipping?: string;
}): BackorderDraft {
  return {
    id: undefined,
    date: getTodayIsoDate(),
    poNumber: '',
    customerId: prefill?.customerId || '',
    customerName: prefill?.customerName || '',
    customerBranch: prefill?.customerBranch || '',
    customerAddress: prefill?.customerAddress || '',
    customerShipping: prefill?.customerShipping || '',
    note: '',
    images: [],
    items: [],
  };
}

export interface AppProps {
  initialUser?: UserAccount | null;
  isDarkExternal?: boolean;
  onToggleThemeExternal?: () => void;
  onSessionCleared?: () => void;
}

export default function App({
  initialUser,
  isDarkExternal,
  onToggleThemeExternal,
  onSessionCleared,
}: AppProps = {}) {
  const { lang, t } = useLanguage();
  const [internalIsDark, setInternalIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sskTheme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const isDark = typeof isDarkExternal === 'boolean' ? isDarkExternal : internalIsDark;
  const toggleTheme = useCallback(() => {
    if (onToggleThemeExternal) {
      onToggleThemeExternal();
    } else {
      setInternalIsDark((d) => !d);
    }
  }, [onToggleThemeExternal]);

  const [user, setUser] = useState<UserAccount | null>(() => {
    if (initialUser !== undefined) {
      return initialUser ? { ...initialUser, role: normalizeRoleName(initialUser.role) } : null;
    }
    try {
      const saved = localStorage.getItem('sskUser');
      if (!saved) return null;
      if (!getSessionToken()) {
        localStorage.removeItem('sskUser');
        clearCachedSnapshot();
        return null;
      }
      const parsed = JSON.parse(saved) as UserAccount;
      const normalized: UserAccount = { ...parsed, role: normalizeRoleName(parsed.role) };
      if (normalized.role !== parsed.role) {
        try {
          localStorage.setItem('sskUser', JSON.stringify(normalized));
        } catch {
          // ignore
        }
      }
      return normalized;
    } catch {
      return null;
    }
  });
  const userRef = useRef<UserAccount | null>(user);
  userRef.current = user;
  const userUsername = user?.username || '';
  const userRole = user?.role;

  const initialCache = useMemo(
    () => (user ? loadCachedSnapshot(user.username, user.role) : null),
    // Read once on boot for instant first paint; background sync updates state immediately after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [activePage, setActivePage] = useState<PageId>('home');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('');
  const [productsNavVersion, setProductsNavVersion] = useState(0);
  const [products, setProducts] = useState<Product[]>(() => initialCache?.products ?? []);
  const [customers, setCustomers] = useState<Customer[]>(() => initialCache?.customers ?? []);
  const [quotations, setQuotations] = useState<QuotationRecord[]>(() => initialCache?.quotations ?? []);
  const [backorders, setBackorders] = useState<BackorderRecord[]>(() =>
    user && canViewBackorderRecords(user.role) && initialCache?.backorders
      ? initialCache.backorders
      : []
  );
  const [categoryRules, setCategoryRules] = useState<CategoryRuleItem[]>(() => initialCache?.categoryRules ?? []);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUserOption[]>([]);
  const [notifications, setNotifications] = useState<RealtimeNotification[]>(() => initialCache?.notifications ?? []);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    user && canViewAuditLogs(user.role) && initialCache?.auditLogs ? initialCache.auditLogs : []
  );
  const deletedAuditLogIdsRef = useRef<Set<string>>(new Set());
  const auditLogsClearedAtRef = useRef<string | null>(null);
  const filterClientAuditLogs = useCallback((list: readonly AuditLogEntry[]): AuditLogEntry[] => {
    const deletedSet = deletedAuditLogIdsRef.current;
    const clearedAt = auditLogsClearedAtRef.current;
    if (deletedSet.size === 0 && !clearedAt) {
      return Array.isArray(list) ? [...list] : [];
    }
    return (Array.isArray(list) ? list : []).filter((item) => {
      if (!item || !item.id) return false;
      if (deletedSet.has(item.id)) return false;
      if (clearedAt && item.createdAt && String(item.createdAt) <= clearedAt) return false;
      return true;
    });
  }, []);
  const [onlineUsers, setOnlineUsers] = useState<ActiveUserPresence[]>([]);
  const [toasts, setToasts] = useState<RealtimeNotification[]>([]);
  const [undoToasts, setUndoToasts] = useState<UndoToastItem[]>([]);

  const [wsConnected, setWsConnected] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseRealtimeStatus>('unconfigured');
  const [syncing, setSyncing] = useState(false);
  const [initialDataLoaded, setInitialDataLoaded] = useState(() => Boolean(initialCache));
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [notificationFocusTarget, setNotificationFocusTarget] =
    useState<NotificationFocusTarget | null>(null);
  const notificationFocusNonceRef = useRef(0);

  // Google Sheets & Firebase Google Auth state (access token kept in memory only)
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() =>
    getGoogleAccessToken()
  );
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState<boolean>(
    () => !getGoogleAccessToken()
  );
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [sheetsConfig, setSheetsConfig] = useState<SheetsSyncConfig | null>(null);
  const [serviceAccountStatus, setServiceAccountStatus] =
    useState<ServiceAccountPublicStatus>({
      configured: false,
      clientEmail: null,
    });
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [sheetsSyncing, setSheetsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [deadLetterCount, setDeadLetterCount] = useState(0);

  const initialRestoredDraft = useMemo(
    () =>
      typeof window !== 'undefined' && user?.username
        ? loadQuotationDraftFromStorage(window.localStorage, user.username)
        : null,
    // Read once on mount for logged-in user; handleLoginSuccess handles fresh sign-ins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [isEditingQuotation, setIsEditingQuotation] = useState(
    () => Boolean(initialRestoredDraft?.isEditingQuotation)
  );
  const [draft, setDraft] = useState<QuotationDraft>(() =>
    initialRestoredDraft
      ? initialRestoredDraft.draft
      : createBlankDraft(
          '',
          lang,
          resolveSalesContactForUser(user),
          resolveSalesPhoneForUser(user)
        )
  );
  const [draftRestoredAt, setDraftRestoredAt] = useState<string | null>(
    () => initialRestoredDraft?.savedAt ?? null
  );
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(
    () => initialRestoredDraft?.savedAt ?? null
  );
  const [isEditingBackorder, setIsEditingBackorder] = useState(false);
  const [backorderDraft, setBackorderDraft] = useState<BackorderDraft>(() =>
    createBlankBackorderDraft()
  );

  const [dialog, setDialog] = useState<DialogState>({
    open: false,
    mode: 'alert',
    variant: 'info',
    title: '',
    message: '',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isEditingQuotationRef = useRef(isEditingQuotation);
  isEditingQuotationRef.current = isEditingQuotation;
  const draftRef = useRef<QuotationDraft>(draft);
  draftRef.current = draft;
  const draftNeedsFlushRef = useRef(false);
  const skipNextAutoSaveEffectRef = useRef(Boolean(initialRestoredDraft));
  const isEditingBackorderRef = useRef(isEditingBackorder);
  isEditingBackorderRef.current = isEditingBackorder;
  const activePageRef = useRef<PageId>(activePage);
  activePageRef.current = activePage;
  const pageStackRef = useRef<PageId[]>(createPageStack('home'));
  const langRef = useRef(lang);
  langRef.current = lang;
  const sheetsPollInFlightRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const gasPollInFlightRef = useRef(false);
  const migratingFallbackBackordersRef = useRef(false);
  const knownHashesRef = useRef<SyncEntityHashes>(initialCache?.hashes ?? {});
  const quotationsRef = useRef<QuotationRecord[]>(quotations);
  quotationsRef.current = quotations;
  const customersRef = useRef<Customer[]>(customers);
  customersRef.current = customers;
  const backordersRef = useRef<BackorderRecord[]>(backorders);
  backordersRef.current = backorders;
  const usersRef = useRef<UserAccount[]>(users);
  usersRef.current = users;
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsInitializedRef = useRef(false);
  const notificationsRef = useRef<RealtimeNotification[]>(notifications);
  notificationsRef.current = notifications;
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const notifDrawerOpenRef = useRef(notifDrawerOpen);
  notifDrawerOpenRef.current = notifDrawerOpen;
  const baseDocumentTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : 'SSK Price List & Quotation'
  );
  const openNotificationsRef = useRef<(targetId?: string) => void>(() => {});
  const undoTimersRef = useRef<Record<string, number>>({});

  const dismissUndoToast = useCallback((id: string) => {
    if (undoTimersRef.current[id]) {
      window.clearTimeout(undoTimersRef.current[id]);
      delete undoTimersRef.current[id];
    }
    setUndoToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushUndoToast = useCallback(
    (toast: Omit<UndoToastItem, 'id'>) => {
      const id = `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = toast.durationMs || 6000;
      const entry: UndoToastItem = { ...toast, id, durationMs };
      setUndoToasts((prev) => [...prev.slice(-2), entry]);
      undoTimersRef.current[id] = window.setTimeout(() => {
        dismissUndoToast(id);
      }, durationMs);
    },
    [dismissUndoToast]
  );

  useEffect(() => {
    return () => {
      Object.values(undoTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  // Auto-save active quotation draft per user (debounced + immediate flush on unload)
  useEffect(() => {
    if (!userUsername || typeof window === 'undefined') return;
    if (skipNextAutoSaveEffectRef.current) {
      skipNextAutoSaveEffectRef.current = false;
      return;
    }
    const meaningful = hasMeaningfulQuotationDraft(draft, isEditingQuotation);
    if (!meaningful) {
      draftNeedsFlushRef.current = false;
      clearQuotationDraftFromStorage(window.localStorage, userUsername);
      setLastAutoSavedAt(null);
      return;
    }
    draftNeedsFlushRef.current = true;
    const timer = window.setTimeout(() => {
      const saved = saveQuotationDraftToStorage(
        window.localStorage,
        userUsername,
        draftRef.current,
        isEditingQuotationRef.current
      );
      draftNeedsFlushRef.current = false;
      setLastAutoSavedAt(saved?.savedAt ?? null);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, isEditingQuotation, userUsername]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flushPendingDraft = () => {
      const activeUser = userRef.current;
      if (!activeUser?.username || !draftNeedsFlushRef.current) return;
      saveQuotationDraftToStorage(
        window.localStorage,
        activeUser.username,
        draftRef.current,
        isEditingQuotationRef.current
      );
      draftNeedsFlushRef.current = false;
    };
    window.addEventListener('beforeunload', flushPendingDraft);
    window.addEventListener('pagehide', flushPendingDraft);
    return () => {
      window.removeEventListener('beforeunload', flushPendingDraft);
      window.removeEventListener('pagehide', flushPendingDraft);
    };
  }, []);

  // Apply .dark class to <html> when App owns theme state
  useEffect(() => {
    if (typeof isDarkExternal === 'boolean') return;
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('sskTheme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark, isDarkExternal]);

  // Hydrate full snapshot from IndexedDB on mount when localStorage didn't hold it
  useEffect(() => {
    if (!userUsername || !userRole || initialCache) return;
    let cancelled = false;
    void loadCachedSnapshotAsync(userUsername, userRole).then((cached) => {
      if (cancelled || !cached) return;
      setProducts((prev) => (prev.length > 0 ? prev : cached.products));
      setCustomers((prev) => (prev.length > 0 ? prev : cached.customers));
      setQuotations((prev) => (prev.length > 0 ? prev : cached.quotations));
      setCategoryRules((prev) => (prev.length > 0 ? prev : cached.categoryRules));
      if (canViewBackorderRecords(userRole) && Array.isArray(cached.backorders)) {
        setBackorders((prev) => (prev.length > 0 ? prev : cached.backorders!));
      }
      if (Array.isArray(cached.notifications)) {
        setNotifications((prev) => (prev.length > 0 ? prev : cached.notifications));
      }
      if (canViewAuditLogs(userRole) && Array.isArray(cached.auditLogs)) {
        const nextCachedAuditLogs = filterClientAuditLogs(cached.auditLogs);
        setAuditLogs((prev) => (prev.length > 0 ? prev : nextCachedAuditLogs));
      }
      if (cached.hashes) {
        knownHashesRef.current = { ...cached.hashes, ...knownHashesRef.current };
      }
      setInitialDataLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userUsername, userRole, initialCache]);

  const showAlert = useCallback(
    (
      title: string,
      message: string,
      variant: DialogState['variant'] = 'info'
    ) => {
      setDialog({ open: true, mode: 'alert', variant, title, message });
    },
    []
  );

  const showConfirm = useCallback(
    (title: string, message: string, onConfirm: () => void) => {
      setDialog({
        open: true,
        mode: 'confirm',
        variant: 'warning',
        title,
        message,
        onConfirm,
      });
    },
    []
  );

  const toastTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    return () => {
      Object.values(toastTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      toastTimersRef.current = {};
    };
  }, []);

  const pushToast = useCallback((notif: RealtimeNotification) => {
    setToasts((prev) => {
      const deduped = prev.filter((item) => item.id !== notif.id);
      return [notif, ...deduped].slice(0, 3);
    });
    if (toastTimersRef.current[notif.id]) {
      window.clearTimeout(toastTimersRef.current[notif.id]);
    }
    toastTimersRef.current[notif.id] = window.setTimeout(() => {
      delete toastTimersRef.current[notif.id];
      setToasts((prev) => prev.filter((t) => t.id !== notif.id));
    }, 6000);
  }, []);

  const showBrowserPopupNotification = useCallback(
    (notif: RealtimeNotification, unreadCountOverride?: number) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;
      const iconUrl = resolvePublicAssetUrl('/pwa-192x192.png', import.meta.env.BASE_URL);
      const badgeCount = Math.max(
        1,
        unreadCountOverride ?? computeUnreadCount(notificationsRef.current, user?.username)
      );

      void notifyServiceWorkerAlert(notif, badgeCount, iconUrl).then((handledBySw) => {
        if (handledBySw) return;
        try {
          const n = new window.Notification(notif.title, {
            body: notif.message,
            tag: notif.id ? `ssk-notif-${notif.id}` : 'ssk-live-alert',
            icon: iconUrl,
          });
          n.onclick = () => {
            try {
              window.focus();
              n.close();
            } catch {
              // ignore focus errors
            }
            openNotificationsRef.current(notif.id);
          };
        } catch {
          // ignore unsupported browser Notification constructor
        }
      });
    },
    [user?.username]
  );

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data as {
        type?: string;
        notificationId?: string;
        subscription?: PushSubscriptionJSON;
      } | null;
      if (payload?.type === 'SSK_OPEN_NOTIFICATION') {
        openNotificationsRef.current(payload.notificationId || undefined);
      } else if (
        payload?.type === 'SSK_PUSH_SUBSCRIPTION_CHANGED' &&
        payload.subscription &&
        user?.username
      ) {
        void persistPushSubscriptionJson(user.username, payload.subscription);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [user?.username]);

  const processIncomingNotifications = useCallback(
    (incoming: RealtimeNotification[], usernameOverride?: string | null) => {
      const activeUser = usernameOverride ?? user?.username;
      const newlyArrived = extractNewUnreadNotifications(
        incoming,
        seenNotificationIdsRef.current,
        activeUser,
        notificationsInitializedRef.current
      );
      notificationsInitializedRef.current = true;
      if (!notifDrawerOpenRef.current && newlyArrived.length > 0) {
        const mergedById = new Map<string, RealtimeNotification>();
        for (const n of notificationsRef.current) mergedById.set(n.id, n);
        for (const n of incoming) mergedById.set(n.id, n);
        const exactUnread = computeUnreadCount(Array.from(mergedById.values()), activeUser);
        void syncAppBadgeSafe(exactUnread);
        void syncServiceWorkerBadge(exactUnread);
        for (const notif of newlyArrived.slice(0, 3)) {
          pushToast(notif);
          showBrowserPopupNotification(notif, exactUnread);
        }
      }
    },
    [pushToast, showBrowserPopupNotification, user?.username]
  );

  // Initialize Firebase Google Auth listener (in-memory token only)
  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (fbUser, token) => {
        setGoogleUser(fbUser);
        setGoogleToken(token);
        setNeedsGoogleAuth(false);
      },
      (fbUser) => {
        setGoogleUser(fbUser);
        setGoogleToken(null);
        setNeedsGoogleAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleGoogleError = useCallback((err: unknown) => {
    if (err instanceof ApiRequestError && err.needsGoogleAuth) {
      invalidateGoogleAccessToken();
      setGoogleToken(null);
      setNeedsGoogleAuth(true);
    }
  }, []);

  const resetToLoggedOutState = useCallback(
    (title: string, message: string) => {
      clearSessionToken();
      try {
        localStorage.removeItem('sskUser');
      } catch {
        // ignore
      }
      clearCachedSnapshot();
      knownHashesRef.current = {};
      seenNotificationIdsRef.current.clear();
      notificationsInitializedRef.current = false;
      Object.values(undoTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      undoTimersRef.current = {};
      Object.values(toastTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      toastTimersRef.current = {};
      setProducts([]);
      setCustomers([]);
      setQuotations([]);
      setUsers([]);
      setAssignableUsers([]);
      setAuditLogs([]);
      setOnlineUsers([]);
      setNotifications([]);
      setToasts([]);
      setUndoToasts([]);
      setInitialDataLoaded(false);
      clearAllBackOverlays();
      setNotifDrawerOpen(false);
      void syncAppBadgeSafe(0);
      setUser(null);
      onSessionCleared?.();
      setBackorders([]);
      draftNeedsFlushRef.current = false;
      setDraftRestoredAt(null);
      setLastAutoSavedAt(null);
      setIsEditingQuotation(false);
      setDraft(createBlankDraft('', lang, ''));
      setIsEditingBackorder(false);
      setBackorderDraft(createBlankBackorderDraft());
      setProductCategoryFilter('');
      setActivePage('home');
      showAlert(title, message, 'warning');
    },
    [showAlert, lang, onSessionCleared]
  );

  const applyLatestSnapshot = useCallback(
    (snap: SyncSnapshotResponse) => {
      if (!snap.productsUnchanged && Array.isArray(snap.products)) {
        setProducts(snap.products);
      }
      if (!snap.customersUnchanged && Array.isArray(snap.customers)) {
        setCustomers(snap.customers);
      }
      if (!snap.quotationsUnchanged && Array.isArray(snap.quotations)) {
        setQuotations((prev) =>
          mergeQuotationsPreservingOmittedInternalNote(prev, snap.quotations!)
        );
      }
      if (!snap.categoryRulesUnchanged && Array.isArray(snap.categoryRules)) {
        setCategoryRules(snap.categoryRules);
      }
      const effectiveRole = snap.currentUser?.role || user?.role;
      const effectiveUsername = snap.currentUser?.username || user?.username;
      if (!canViewBackorderRecords(effectiveRole)) {
        setBackorders([]);
      } else if (!snap.backordersUnchanged) {
        setBackorders((prev) =>
          mergeBackordersPreservingOmittedImages(
            prev,
            mergeBackordersWithFallback(snap.backorders, effectiveUsername)
          )
        );
        if (Array.isArray(snap.backorders)) {
          const pendingLocal = loadFallbackBackorders(effectiveUsername);
          if (pendingLocal.length > 0 && effectiveUsername && !migratingFallbackBackordersRef.current) {
            migratingFallbackBackordersRef.current = true;
            const remoteIds = new Set(snap.backorders.map((b) => b.id));
            void (async () => {
              let pushedAny = false;
              try {
                for (const item of pendingLocal) {
                  if (remoteIds.has(item.id)) {
                    deleteFallbackBackorder(item.id, effectiveUsername);
                    continue;
                  }
                  try {
                    const pushRes = await saveBackorderRequest(item, effectiveUsername);
                    if (!pushRes.usedFallback) {
                      deleteFallbackBackorder(item.id, effectiveUsername);
                      pushedAny = true;
                    }
                  } catch {
                    // leave in local fallback for next sync attempt
                  }
                }
                if (pushedAny) {
                  knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
                  const refreshed = await fetchSyncSnapshot(effectiveUsername, true);
                  if (Array.isArray(refreshed.backorders)) {
                    setBackorders((prev) =>
                      mergeBackordersPreservingOmittedImages(
                        prev,
                        mergeBackordersWithFallback(refreshed.backorders, effectiveUsername)
                      )
                    );
                    if (refreshed.hashes) {
                      knownHashesRef.current = { ...knownHashesRef.current, ...refreshed.hashes };
                    }
                  }
                }
              } finally {
                migratingFallbackBackordersRef.current = false;
              }
            })();
          }
        }
      }
      if (!snap.usersUnchanged && Array.isArray(snap.users)) {
        setUsers(snap.users);
      }
      if (!canAssignCustomerOwners(effectiveRole)) {
        setAssignableUsers([]);
      } else if (Array.isArray(snap.assignableUsers)) {
        setAssignableUsers(snap.assignableUsers);
      }
      setInitialDataLoaded(true);
      if (!snap.notificationsUnchanged && Array.isArray(snap.notifications)) {
        setNotifications(snap.notifications);
        processIncomingNotifications(
          snap.notifications,
          snap.currentUser?.username ?? user?.username
        );
      }
      if (!canViewAuditLogs(effectiveRole)) {
        setAuditLogs([]);
      } else if (!snap.auditLogsUnchanged && Array.isArray(snap.auditLogs)) {
        setAuditLogs(filterClientAuditLogs(snap.auditLogs));
      }
      if (Array.isArray(snap.onlineUsers)) {
        setOnlineUsers(snap.onlineUsers);
      }
      if (snap.hashes) {
        knownHashesRef.current = {
          ...knownHashesRef.current,
          ...snap.hashes,
        };
      }
      setSheetsConfig(snap.sheetsConfig ?? null);
      if (snap.serviceAccount) {
        setServiceAccountStatus(snap.serviceAccount);
      }
      if (typeof snap.pushServerUrl === 'string') {
        const pushUrlChanged = syncPushServerUrlFromSync(snap.pushServerUrl);
        const activePushUser = snap.currentUser?.username || userRef.current?.username;
        if (
          pushUrlChanged &&
          activePushUser &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          setPushSubscriptionState('connecting');
          void ensurePushSubscription(activePushUser).then((res) => {
            setPushSubscriptionState(
              res === 'subscribed'
                ? 'subscribed'
                : res === 'unsupported'
                  ? 'unsupported'
                  : 'unavailable'
            );
          });
        }
      }
      setLastSyncedAt(new Date().toISOString());

      const latestQuotations =
        !snap.quotationsUnchanged && Array.isArray(snap.quotations)
          ? snap.quotations
          : quotationsRef.current;

      if (!isEditingQuotationRef.current && snap.nextQuoteNumber) {
        const nextNum = snap.nextQuoteNumber;
        setDraft((prev) => {
          const collides = latestQuotations.some((q) => q.quoteNumber === prev.quoteNumber);
          if (!hasMeaningfulQuotationDraft(prev) || collides) {
            return prev.quoteNumber === nextNum ? prev : { ...prev, quoteNumber: nextNum };
          }
          return prev;
        });
      }

      const currentUser = userRef.current;
      if (snap.currentUser && currentUser) {
        if (
          snap.currentUser.role !== currentUser.role ||
          snap.currentUser.name !== currentUser.name ||
          (snap.currentUser.phone || '') !== (currentUser.phone || '') ||
          snap.currentUser.status !== currentUser.status
        ) {
          const updatedUser: UserAccount = { ...currentUser, ...snap.currentUser };
          setUser(updatedUser);
          if (!isEditingQuotationRef.current) {
            const nextContact = resolveSalesContactForUser(updatedUser);
            const nextPhone = resolveSalesPhoneForUser(updatedUser);
            setDraft((prev) =>
              prev.salesContact === nextContact && (prev.salesPhone || '') === nextPhone
                ? prev
                : { ...prev, salesContact: nextContact, salesPhone: nextPhone }
            );
          }
          try {
            localStorage.setItem('sskUser', JSON.stringify(updatedUser));
          } catch {
            // ignore
          }
        }
      }
    },
    [processIncomingNotifications]
  );

  const applyMutationMeta = useCallback(
    (res: {
      notifications?: RealtimeNotification[];
      auditLogs?: AuditLogEntry[];
      sheetsConfig?: SheetsSyncConfig | null;
      onlineUsers?: ActiveUserPresence[];
      hashes?: SyncEntityHashes;
    }) => {
      if (Array.isArray(res.notifications)) {
        setNotifications(res.notifications);
        processIncomingNotifications(res.notifications);
      }
      if (Array.isArray(res.auditLogs) && canViewAuditLogs(userRef.current?.role)) {
        setAuditLogs(filterClientAuditLogs(res.auditLogs));
      }
      if (res.sheetsConfig !== undefined) {
        setSheetsConfig(res.sheetsConfig ?? null);
      }
      if (Array.isArray(res.onlineUsers)) {
        setOnlineUsers(res.onlineUsers);
      }
      if (res.hashes) {
        knownHashesRef.current = {
          ...knownHashesRef.current,
          ...res.hashes,
        };
      }
      setLastSyncedAt(new Date().toISOString());
    },
    [processIncomingNotifications]
  );

  const syncData = useCallback(async (waitForSheets = false) => {
    const currentUser = userRef.current;
    if (!currentUser || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setSyncing(true);
    try {
      await waitForExpressBackendProbe();
      const useGasTransport = shouldUseGasTransport();
      const snap = await fetchSyncSnapshot(
        currentUser.username,
        Boolean(waitForSheets),
        useGasTransport ? knownHashesRef.current : undefined,
        waitForSheets
      );
      applyLatestSnapshot(snap);

      const activeRole = snap.currentUser?.role || currentUser.role;
      if (canAssignCustomerOwners(activeRole) && !useGasTransport) {
        void fetchSyncQueueStatus().then((st) => {
          if (st && typeof st.deadLetterCount === 'number') {
            setDeadLetterCount(st.deadLetterCount);
          }
        });
      } else {
        setDeadLetterCount(0);
      }
      if (!canViewBackorderRecords(activeRole)) {
        setActivePage((prev) =>
          prev === 'backorders' || prev === 'backorder-records' ? 'products' : prev
        );
      } else if (!canAccessBackorders(activeRole)) {
        setActivePage((prev) => (prev === 'backorders' ? 'backorder-records' : prev));
      }
      if (!canViewAuditLogs(activeRole)) {
        setActivePage((prev) => (prev === 'audit-log' ? 'products' : prev));
      }
      const latestQuotations =
        !snap.quotationsUnchanged && Array.isArray(snap.quotations)
          ? snap.quotations
          : quotationsRef.current;

      if (!isEditingQuotationRef.current && !snap.nextQuoteNumber) {
        const computedNextNum = Array.isArray(snap.quotations)
          ? getNextQuoteNumber(latestQuotations.map((q) => q.quoteNumber))
          : (await fetchNextQuoteNumber(currentUser.username)).quoteNumber;
        setDraft((prev) => {
          const collides = latestQuotations.some((q) => q.quoteNumber === prev.quoteNumber);
          if (!hasMeaningfulQuotationDraft(prev) || collides) {
            return { ...prev, quoteNumber: computedNextNum };
          }
          return prev;
        });
      }

      if (activeRole === 'Super Admin' && !snap.usersUnchanged && !Array.isArray(snap.users)) {
        const usersRes = await fetchUsersRequest(currentUser.username);
        setUsers(usersRes.users);
      }

      const activeToken = getGoogleAccessToken();
      if (
        !useGasTransport &&
        snap.sheetsConfig?.autoSyncEnabled &&
        (activeToken || snap.serviceAccount?.configured)
      ) {
        const runBrowserOAuthPull = async () => {
          try {
            const pullRes = await pullFromGoogleSheetsRequest(
              currentUser.username,
              activeToken,
              false
            );
            setSheetsConfig(pullRes.sheetsConfig);
            setLastSyncedAt(new Date().toISOString());
            if (pullRes.changed) {
              const refreshedSnap = await fetchSyncSnapshot(currentUser.username);
              applyLatestSnapshot(refreshedSnap);
            }
          } catch (sheetsErr) {
            handleGoogleError(sheetsErr);
          }
        };
        if (waitForSheets) {
          await runBrowserOAuthPull();
        } else {
          void runBrowserOAuthPull();
        }
      }
      if (useGasTransport) {
        setWsConnected(true);
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401 && !err.needsGoogleAuth) {
        resetToLoggedOutState(
          t('เซสชันหมดอายุหรือไม่พบสิทธิ์ผู้ใช้งาน', 'Session Expired or Account Unavailable'),
          err.message || t('กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'Please sign in again')
        );
        return;
      }
      showAlert(
        t('เชื่อมต่อข้อมูลไม่สำเร็จ', 'Sync Failed'),
        err instanceof Error ? err.message : t('ไม่สามารถโหลดข้อมูลจากเซิร์ฟเวอร์ได้', 'Unable to load data from server'),
        'error'
      );
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
      setInitialDataLoaded(true);
    }
  }, [applyLatestSnapshot, resetToLoggedOutState, showAlert, handleGoogleError, t]);

  const refreshAfterMutationIfNoWs = useCallback(async () => {
    if (!user || shouldUseGasTransport()) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      try {
        const snap = await fetchSyncSnapshot(user.username);
        applyLatestSnapshot(snap);
      } catch {
        // ignore fallback refresh error
      }
    }
  }, [user, applyLatestSnapshot]);

  // Real-time WebSocket connection (or fast delta-hash polling inside Google Apps Script)
  useEffect(() => {
    const currentUser = userRef.current;
    if (!currentUser || !userUsername || !userRole) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let cleanupMode: (() => void) | null = null;
    let attempt = 0;

    const startRealtimeTransport = async () => {
      await waitForExpressBackendProbe();
      if (cancelled) return;

      if (shouldUseGasTransport()) {
        void syncData(false);

        const pollGasOnce = async () => {
          if (
            cancelled ||
            document.visibilityState !== 'visible' ||
            gasPollInFlightRef.current ||
            syncInFlightRef.current ||
            clientMutationQueue.hasPendingMutations()
          ) {
            return;
          }
          gasPollInFlightRef.current = true;
          try {
            const snap = await fetchSyncSnapshot(
              userUsername,
              false,
              knownHashesRef.current
            );
            if (cancelled || clientMutationQueue.hasPendingMutations()) return;
            applyLatestSnapshot(snap);
            setWsConnected(true);
            if (!isEditingQuotationRef.current && !snap.nextQuoteNumber) {
              const latestQuotes =
                !snap.quotationsUnchanged && Array.isArray(snap.quotations)
                  ? snap.quotations
                  : quotationsRef.current;
              const nextQ = getNextQuoteNumber(latestQuotes.map((q) => q.quoteNumber));
              setDraft((prev) => {
                const collides = latestQuotes.some((q) => q.quoteNumber === prev.quoteNumber);
                return !hasMeaningfulQuotationDraft(prev) || collides
                  ? { ...prev, quoteNumber: nextQ }
                  : prev;
              });
            }
            const activeRole = snap.currentUser?.role || userRole;
            if (activeRole === 'Super Admin' && !snap.usersUnchanged && !Array.isArray(snap.users)) {
              const usersRes = await fetchUsersRequest(userUsername);
              if (!cancelled) setUsers(usersRes.users);
            }
          } catch (err) {
            if (err instanceof ApiRequestError && err.status === 401 && !err.needsGoogleAuth && !cancelled) {
              resetToLoggedOutState(
                t('เซสชันหมดอายุหรือไม่พบสิทธิ์ผู้ใช้งาน', 'Session Expired or Account Unavailable'),
                err.message || t('บัญชีผู้ใช้งานถูกระงับหรือลบออกจากระบบ', 'Account suspended or removed')
              );
            }
            // keep last state on transient GAS poll error
          } finally {
            gasPollInFlightRef.current = false;
          }
        };

        const handleVisibilityChange = () => {
          if (document.visibilityState === 'visible') {
            void pollGasOnce();
          }
        };

        const timer = window.setInterval(pollGasOnce, 8000);
        document.addEventListener('visibilitychange', handleVisibilityChange);
        cleanupMode = () => {
          gasPollInFlightRef.current = false;
          window.clearInterval(timer);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
        return;
      }

      const connect = () => {
      if (cancelled) return;
      const latestUser = userRef.current;
      const sessionToken = getSessionToken();
      if (!latestUser || !sessionToken) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        ws.send(
          JSON.stringify({
            type: 'auth',
            token: sessionToken,
            skipSnapshot: true,
          })
        );
        attempt = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data) as ServerWsMessage;
          if (msg.type === 'snapshot') {
            setProducts(msg.payload.products);
            setCustomers(msg.payload.customers);
            setQuotations((prev) =>
              mergeQuotationsPreservingOmittedInternalNote(prev, msg.payload.quotations)
            );
            setBackorders((prev) =>
              canViewBackorderRecords(user.role)
                ? mergeBackordersPreservingOmittedImages(
                    prev,
                    mergeBackordersWithFallback(msg.payload.backorders, user.username)
                  )
                : []
            );
            if (Array.isArray(msg.payload.categoryRules)) {
              setCategoryRules(msg.payload.categoryRules);
            }
            setNotifications(msg.payload.notifications);
            processIncomingNotifications(msg.payload.notifications);
            if (canViewAuditLogs(user.role) && Array.isArray(msg.payload.auditLogs)) {
              setAuditLogs(filterClientAuditLogs(msg.payload.auditLogs));
            }
            if (canAssignCustomerOwners(user.role) && Array.isArray(msg.payload.assignableUsers)) {
              setAssignableUsers(msg.payload.assignableUsers);
            }
            setOnlineUsers(msg.payload.onlineUsers);
            setSheetsConfig(msg.payload.sheetsConfig ?? null);
            setLastSyncedAt(new Date().toISOString());
            setInitialDataLoaded(true);
            if (!isEditingQuotationRef.current) {
              const nextQ = getNextQuoteNumber(
                msg.payload.quotations.map((q) => q.quoteNumber)
              );
              setDraft((prev) => {
                const collides = msg.payload.quotations.some(
                  (q) => q.quoteNumber === prev.quoteNumber
                );
                return !hasMeaningfulQuotationDraft(prev) || collides
                  ? { ...prev, quoteNumber: nextQ }
                  : prev;
              });
            }
          } else if (msg.type === 'products:updated') {
            setProducts(msg.payload);
            setLastSyncedAt(new Date().toISOString());
          } else if (msg.type === 'customers:updated') {
            setCustomers(msg.payload);
            setLastSyncedAt(new Date().toISOString());
          } else if (msg.type === 'quotations:updated') {
            setQuotations((prev) =>
              mergeQuotationsPreservingOmittedInternalNote(prev, msg.payload)
            );
            setLastSyncedAt(new Date().toISOString());
            if (!isEditingQuotationRef.current) {
              const nextQ = getNextQuoteNumber(
                msg.payload.map((q) => q.quoteNumber)
              );
              setDraft((prev) => {
                const collides = msg.payload.some(
                  (q) => q.quoteNumber === prev.quoteNumber
                );
                return !hasMeaningfulQuotationDraft(prev) || collides
                  ? { ...prev, quoteNumber: nextQ }
                  : prev;
              });
            }
          } else if (msg.type === 'backorders:updated') {
            if (canViewBackorderRecords(user.role)) {
              setBackorders((prev) =>
                mergeBackordersPreservingOmittedImages(prev, msg.payload)
              );
              setLastSyncedAt(new Date().toISOString());
            }
          } else if (msg.type === 'categoryRules:updated') {
            setCategoryRules(msg.payload);
            setLastSyncedAt(new Date().toISOString());
          } else if (msg.type === 'users:updated') {
            const selfUpdated = msg.payload.find(
              (u) => u.username.trim().toLowerCase() === user.username.trim().toLowerCase()
            );
            if (!selfUpdated || selfUpdated.status === 'Inactive') {
              resetToLoggedOutState(
                t('บัญชีผู้ใช้งานถูกระงับหรือเปลี่ยนแปลง', 'Account Disabled or Changed'),
                t('กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'Please sign in again')
              );
              return;
            }
            if (
              selfUpdated.role !== user.role ||
              selfUpdated.name !== user.name ||
              (selfUpdated.phone || '') !== (user.phone || '')
            ) {
              const updatedUser: UserAccount = { ...user, ...selfUpdated };
              setUser(updatedUser);
              if (!isEditingQuotationRef.current) {
                const nextContact = resolveSalesContactForUser(updatedUser);
                const nextPhone = resolveSalesPhoneForUser(updatedUser);
                setDraft((prev) =>
                  prev.salesContact === nextContact && (prev.salesPhone || '') === nextPhone
                    ? prev
                    : { ...prev, salesContact: nextContact, salesPhone: nextPhone }
                );
              }
              if (!canViewBackorderRecords(selfUpdated.role)) {
                setBackorders([]);
                setActivePage((prev) =>
                  prev === 'backorders' || prev === 'backorder-records' ? 'products' : prev
                );
              } else if (!canAccessBackorders(selfUpdated.role)) {
                setIsEditingBackorder(false);
                setActivePage((prev) => (prev === 'backorders' ? 'backorder-records' : prev));
              }
              try {
                localStorage.setItem('sskUser', JSON.stringify(updatedUser));
              } catch {
                // ignore
              }
            }
            if (selfUpdated.role === 'Super Admin') {
              fetchUsersRequest(user.username)
                .then((res) => setUsers(res.users))
                .catch(() => setUsers(msg.payload));
            }
            setLastSyncedAt(new Date().toISOString());
          } else if (msg.type === 'assignableUsers:updated') {
            if (canAssignCustomerOwners(user.role)) {
              setAssignableUsers(msg.payload);
            }
          } else if (msg.type === 'notification:new') {
            setNotifications((prev) =>
              prev.some((n) => n.id === msg.payload.id)
                ? prev
                : [msg.payload, ...prev].slice(0, 60)
            );
            processIncomingNotifications([msg.payload]);
          } else if (msg.type === 'notifications:updated') {
            setNotifications(msg.payload);
          } else if (msg.type === 'auditLogs:updated') {
            if (canViewAuditLogs(user.role)) {
              setAuditLogs(filterClientAuditLogs(msg.payload));
            }
          } else if (msg.type === 'presence:updated') {
            setOnlineUsers(msg.payload);
          } else if (msg.type === 'sheets:status') {
            setSheetsConfig(msg.payload);
            setLastSyncedAt(new Date().toISOString());
          }
        } catch {
          // ignore malformed ws message
        }
      };

      ws.onclose = (event) => {
        if (cancelled) return;
        setWsConnected(false);
        if (event.code === 4001) {
          resetToLoggedOutState(
            t('เซสชันหมดอายุหรือไม่พบสิทธิ์ผู้ใช้งาน', 'Session Expired or Account Unavailable'),
            t('กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'Please sign in again')
          );
          return;
        }
        const delay = Math.min(8000, 1000 * Math.pow(1.5, attempt));
        attempt += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

      void syncData(false);
      connect();
      cleanupMode = () => {
        if (reconnectTimerRef.current !== null) {
          clearTimeout(reconnectTimerRef.current);
        }
        if (wsRef.current) {
          wsRef.current.close();
          wsRef.current = null;
        }
      };
    };

    void startRealtimeTransport();

    return () => {
      cancelled = true;
      cleanupMode?.();
    };
  }, [userUsername, userRole, syncData, processIncomingNotifications, resetToLoggedOutState, applyLatestSnapshot, t]);

  // Persist stale-while-revalidate snapshot asynchronously in IndexedDB for instant next page load (excludes passwords)
  useEffect(() => {
    if (!userUsername || !userRole || !initialDataLoaded) return;
    const timer = window.setTimeout(() => {
      void saveCachedSnapshotAsync(
        buildCachedSnapshot({
          username: userUsername,
          role: userRole,
          products,
          customers,
          quotations,
          backorders: canViewBackorderRecords(userRole) ? backorders : undefined,
          categoryRules,
          notifications,
          auditLogs: canViewAuditLogs(userRole) ? auditLogs : undefined,
          hashes: knownHashesRef.current,
        })
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [userUsername, userRole, initialDataLoaded, products, customers, quotations, backorders, categoryRules, notifications, auditLogs]);

  const [pushSubscriptionState, setPushSubscriptionState] = useState<
    'idle' | 'connecting' | 'subscribed' | 'unavailable' | 'unsupported'
  >('idle');

  // Keep Service Worker registered eagerly and Web Push synced automatically when permission is granted
  useEffect(() => {
    void registerAppServiceWorker();
    if (!userUsername || typeof window === 'undefined' || !('Notification' in window)) {
      setPushSubscriptionState('idle');
      return;
    }
    let cancelled = false;
    let retryTimer: number | null = null;

    const syncPush = (attempt = 0) => {
      if (cancelled) return;
      if (window.Notification.permission !== 'granted') {
        setPushSubscriptionState('idle');
        return;
      }
      setPushSubscriptionState((prev) => (prev === 'subscribed' ? 'subscribed' : 'connecting'));
      void ensurePushSubscription(userUsername).then((result) => {
        if (cancelled) return;
        if (result === 'subscribed') {
          setPushSubscriptionState('subscribed');
        } else if (result === 'unsupported') {
          setPushSubscriptionState('unsupported');
        } else {
          setPushSubscriptionState('unavailable');
          const delay = Math.min(30000, 2500 * Math.pow(1.6, attempt));
          retryTimer = window.setTimeout(() => syncPush(attempt + 1), delay);
        }
      });
    };

    syncPush(0);
    const onOnline = () => syncPush(0);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncPush(0);
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userUsername]);

  // Supabase Realtime (< 1s Broadcast 'live-alerts' + Postgres Changes on public.products)
  useEffect(() => {
    if (!user) {
      setSupabaseStatus('unconfigured');
      return;
    }

    let refreshTimer: number | null = null;
    const scheduleBackgroundRefresh = (category?: string) => {
      if (refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        if (
          document.visibilityState === 'visible' &&
          !clientMutationQueue.hasPendingMutations()
        ) {
          const nextHashes = { ...knownHashesRef.current };
          if (!category || category === 'product') nextHashes.products = undefined;
          if (!category || category === 'quotation') nextHashes.quotations = undefined;
          if (!category || category === 'customer') nextHashes.customers = undefined;
          if (!category || category === 'backorder') nextHashes.backorders = undefined;
          if (!category || category === 'user') nextHashes.users = undefined;
          knownHashesRef.current = nextHashes;
          void syncData();
        }
      }, 250);
    };

    const recentBroadcastTargets = new Map<string, number>();

    const unsubscribe = subscribeSupabaseLiveAlerts({
      onStatusChange: (status) => {
        setSupabaseStatus(status);
      },
      onBroadcastAlert: (notif) => {
        if (notif.targetId) {
          const now = Date.now();
          recentBroadcastTargets.set(String(notif.targetId).trim().toLowerCase(), now);
          if (recentBroadcastTargets.size > 100) {
            for (const [k, ts] of recentBroadcastTargets.entries()) {
              if (now - ts > 10000) recentBroadcastTargets.delete(k);
            }
          }
        }
        if (shouldSkipSelfActor(notif.actor, user.name, user.username)) return;
        setNotifications((prev) =>
          prev.some((n) => n.id === notif.id)
            ? prev
            : [notif, ...prev].slice(0, 60)
        );
        processIncomingNotifications([notif]);
        setLastSyncedAt(new Date().toISOString());
        scheduleBackgroundRefresh(notif.category);
      },
      onProductUpsert: (incomingProduct, notif) => {
        const existingProduct = productsRef.current.find(
          (p) =>
            p.id === incomingProduct.id ||
            (incomingProduct.code && p.code === incomingProduct.code)
        );
        setProducts((prev) => {
          const idx = prev.findIndex(
            (p) =>
              p.id === incomingProduct.id ||
              (incomingProduct.code && p.code === incomingProduct.code)
          );
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...incomingProduct };
            return next;
          }
          return [...prev, incomingProduct];
        });
        setLastSyncedAt(new Date().toISOString());
        let enrichedNotif = notif;
        if (
          enrichedNotif &&
          existingProduct &&
          typeof existingProduct.price === 'number' &&
          typeof incomingProduct.price === 'number' &&
          Math.abs(existingProduct.price - incomingProduct.price) > 0.0001 &&
          !enrichedNotif.title.includes('ราคา')
        ) {
          const fmt = (v: number) =>
            v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const displayName = incomingProduct.name || incomingProduct.code || incomingProduct.id;
          const isSheets = enrichedNotif.actor.toLowerCase() === 'google sheets';
          enrichedNotif = {
            ...enrichedNotif,
            title: isSheets ? 'แก้ไขราคาสินค้าในสเปรดชีต' : 'แก้ไขราคาสินค้า',
            message: `${displayName} · ราคาใหม่ ${fmt(incomingProduct.price)} บาท (เดิม ${fmt(existingProduct.price)} บาท)`,
          };
        }
        const targetKey = enrichedNotif?.targetId || incomingProduct.id || incomingProduct.code;
        if (
          enrichedNotif &&
          !shouldSkipDuplicatePgAlert(recentBroadcastTargets, targetKey) &&
          !shouldSkipSelfActor(enrichedNotif.actor, user.name, user.username)
        ) {
          setNotifications((prev) =>
            prev.some((n) => n.id === enrichedNotif.id)
              ? prev
              : [enrichedNotif, ...prev].slice(0, 60)
          );
          processIncomingNotifications([enrichedNotif]);
        }
      },
      onProductDelete: (deletedId, notif) => {
        setProducts((prev) => prev.filter((p) => p.id !== deletedId && p.code !== deletedId));
        setLastSyncedAt(new Date().toISOString());
        const targetKey = notif?.targetId || deletedId;
        if (
          notif &&
          !shouldSkipDuplicatePgAlert(recentBroadcastTargets, targetKey) &&
          !shouldSkipSelfActor(notif.actor, user.name, user.username)
        ) {
          setNotifications((prev) =>
            prev.some((n) => n.id === notif.id)
              ? prev
              : [notif, ...prev].slice(0, 60)
          );
          processIncomingNotifications([notif]);
        }
      },
    });

    return () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      unsubscribe();
    };
  }, [userUsername, user?.name, syncData, processIncomingNotifications]);

  // Real-Time Google Sheets -> App auto-polling (every 12 seconds when browser OAuth is used;
  // when server Service Account or GAS is used, backend performs this automatically)
  useEffect(() => {
    if (
      shouldUseGasTransport() ||
      !user ||
      !sheetsConfig?.autoSyncEnabled ||
      serviceAccountStatus.configured ||
      !googleToken ||
      needsGoogleAuth
    ) {
      return;
    }

    const pollOnce = async () => {
      if (document.visibilityState !== 'visible') return;
      if (sheetsPollInFlightRef.current) return;
      const token = getGoogleAccessToken();
      if (!token) return;
      sheetsPollInFlightRef.current = true;
      try {
        const res = await pullFromGoogleSheetsRequest(user.username, token, false);
        setSheetsConfig(res.sheetsConfig);
        setLastSyncedAt(new Date().toISOString());
        if (res.changed) {
          const snap = await fetchSyncSnapshot(user.username);
          applyLatestSnapshot(snap);
        }
      } catch (err) {
        handleGoogleError(err);
      } finally {
        sheetsPollInFlightRef.current = false;
      }
    };

    const timer = window.setInterval(pollOnce, 12000);
    return () => window.clearInterval(timer);
  }, [
    user,
    sheetsConfig?.autoSyncEnabled,
    serviceAccountStatus.configured,
    googleToken,
    needsGoogleAuth,
    handleGoogleError,
    applyLatestSnapshot,
  ]);

  // Helper: Real-Time App -> Google Sheets push when browser OAuth is used
  // (when server Service Account or GAS is used, writes go straight to Sheets)
  const autoPushToSheets = useCallback(
    async (
      targets: Array<'products' | 'customers' | 'quotations' | 'backorders' | 'users'>
    ) => {
      if (
        shouldUseGasTransport() ||
        !user ||
        !sheetsConfig?.autoSyncEnabled ||
        serviceAccountStatus.configured
      ) {
        return;
      }
      const token = getGoogleAccessToken();
      if (!token) return;
      setSheetsSyncing(true);
      try {
        const res = await pushToGoogleSheetsRequest(
          targets,
          user.username,
          token,
          false
        );
        setSheetsConfig(res.sheetsConfig);
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        handleGoogleError(err);
      } finally {
        setSheetsSyncing(false);
      }
    },
    [
      user,
      sheetsConfig?.autoSyncEnabled,
      serviceAccountStatus.configured,
      handleGoogleError,
    ]
  );

  // Google Sheets Modal Handlers
  const handleGoogleSignInAction = async () => {
    setGoogleSigningIn(true);
    try {
      const res = await googleSignIn();
      setGoogleUser(res.user);
      setGoogleToken(res.accessToken);
      setNeedsGoogleAuth(false);
      if (user && sheetsConfig?.autoSyncEnabled) {
        setSheetsSyncing(true);
        try {
          const pullRes = await pullFromGoogleSheetsRequest(
            user.username,
            res.accessToken,
            false
          );
          setSheetsConfig(pullRes.sheetsConfig);
        } finally {
          setSheetsSyncing(false);
        }
      }
    } catch (err) {
      showAlert(
        t('เข้าสู่ระบบ Google ไม่สำเร็จ', 'Google Sign-In Failed'),
        err instanceof Error ? err.message : t('ไม่สามารถยืนยันตัวตน Google ได้', 'Unable to authenticate with Google'),
        'error'
      );
    } finally {
      setGoogleSigningIn(false);
    }
  };

  const handleGoogleSignOutAction = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleToken(null);
    setNeedsGoogleAuth(true);
  };

  const handleInspectSheetAction = async (spreadsheetInput: string) => {
    if (!user) throw new Error(t('กรุณาเข้าสู่ระบบ', 'Please sign in first'));
    const token = getGoogleAccessToken();
    if (!token && !serviceAccountStatus.configured) {
      setNeedsGoogleAuth(true);
      throw new Error(t('กรุณากด Sign in with Google ก่อนตรวจสอบสเปรดชีต', 'Please sign in with Google before inspecting the spreadsheet'));
    }
    try {
      return await inspectGoogleSheetRequest(spreadsheetInput, user.username, token);
    } catch (err) {
      handleGoogleError(err);
      throw err;
    }
  };

  const handleConnectSheetAction = async (params: {
    spreadsheetInput: string;
    tabMapping: SheetsTabMapping;
    autoSyncEnabled: boolean;
    initialDirection: 'pull' | 'push';
  }) => {
    if (!user) return;
    const token = getGoogleAccessToken();
    if (!token && !serviceAccountStatus.configured) {
      setNeedsGoogleAuth(true);
      showAlert(
        t('ต้องยืนยันตัวตน Google', 'Google Sign-In Required'),
        t('กรุณากด Sign in with Google ก่อนเชื่อมต่อสเปรดชีต', 'Please sign in with Google before connecting a spreadsheet'),
        'warning'
      );
      return;
    }

    const executeConnect = async () => {
      setSheetsSyncing(true);
      try {
        const res = await connectGoogleSheetRequest(params, user.username, token);
        setSheetsConfig(res.sheetsConfig);
        const snap = await fetchSyncSnapshot(user.username, true);
        applyLatestSnapshot(snap);
        showAlert(t('เชื่อมต่อสำเร็จ', 'Connected'), t('เชื่อมต่อสเปรดชีตเรียบร้อยแล้ว', 'Spreadsheet connected successfully'), 'success');
      } catch (err) {
        handleGoogleError(err);
        showAlert(
          t('เชื่อมต่อไม่สำเร็จ', 'Connection Failed'),
          err instanceof Error ? err.message : t('ไม่สามารถเชื่อมต่อสเปรดชีตได้', 'Unable to connect spreadsheet'),
          'error'
        );
      } finally {
        setSheetsSyncing(false);
      }
    };

    if (params.initialDirection === 'push') {
      showConfirm(
        t('ยืนยันเขียนข้อมูลลงสเปรดชีต', 'Confirm Push to Spreadsheet'),
        t(
          `ระบบจะอัปเดตข้อมูลในสเปรดชีต (สินค้า ${products.length.toLocaleString('en-US')} รายการ, ลูกค้า ${customers.length} รายการ, ใบเสนอราคา ${quotations.length} ใบ) และเปิดซิงค์อัตโนมัติสองทาง ยืนยันหรือไม่?`,
          `This will push app data (${products.length.toLocaleString('en-US')} products, ${customers.length} customers, ${quotations.length} quotes) to the spreadsheet and enable two-way auto-sync. Continue?`
        ),
        executeConnect
      );
    } else {
      showConfirm(
        t('ยืนยันเชื่อมต่อและเปิดซิงค์อัตโนมัติ', 'Confirm Connect & Auto-Sync'),
        t(
          'ระบบจะดึงข้อมูลล่าสุดจากสเปรดชีตเข้าสู่แอพ และเปิดซิงค์ข้อมูลสองทางอัตโนมัติ (แอพ ↔ สเปรดชีต) ยืนยันหรือไม่?',
          'This will pull the latest data from the spreadsheet and enable two-way auto-sync. Continue?'
        ),
        executeConnect
      );
    }
  };

  const handleCreateNewSheetAction = async (title: string) => {
    if (!user) return;
    const token = getGoogleAccessToken();
    if (!token && !serviceAccountStatus.configured) {
      setNeedsGoogleAuth(true);
      showAlert(
        t('ต้องยืนยันตัวตน Google', 'Google Sign-In Required'),
        t('กรุณากด Sign in with Google ก่อนสร้างสเปรดชีต', 'Please sign in with Google before creating a spreadsheet'),
        'warning'
      );
      return;
    }

    showConfirm(
      t('สร้างสเปรดชีตใหม่', 'Create New Spreadsheet'),
      t(
        `ต้องการสร้างไฟล์ "${title}" ในบัญชีของคุณ พร้อมนำเข้าข้อมูลสินค้า ${products.length.toLocaleString('en-US')} รายการ, ลูกค้า ${customers.length} รายการ และใบเสนอราคา ${quotations.length} ใบ ใช่หรือไม่?`,
        `Create "${title}" in your account and populate ${products.length.toLocaleString('en-US')} products, ${customers.length} customers, and ${quotations.length} quotes?`
      ),
      async () => {
        setSheetsSyncing(true);
        try {
          const res = await createGoogleSheetRequest(title, user.username, token);
          setSheetsConfig(res.sheetsConfig);
          showAlert(
            t('สร้างและเชื่อมต่อสำเร็จ', 'Created & Connected'),
            t(
              `สร้างสเปรดชีต "${res.sheetsConfig.spreadsheetTitle}" และเปิดซิงค์เรียบร้อยแล้ว`,
              `Created spreadsheet "${res.sheetsConfig.spreadsheetTitle}" and enabled auto-sync.`
            ),
            'success'
          );
        } catch (err) {
          handleGoogleError(err);
          showAlert(
            t('สร้างสเปรดชีตไม่สำเร็จ', 'Creation Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถสร้างสเปรดชีตได้', 'Unable to create spreadsheet'),
            'error'
          );
        } finally {
          setSheetsSyncing(false);
        }
      }
    );
  };

  const handleToggleAutoSyncAction = (enabled: boolean) => {
    if (!user) return;
    if (enabled) {
      showConfirm(
        t('เปิดใช้งานซิงค์อัตโนมัติสองทาง', 'Enable Two-Way Auto-Sync'),
        t(
          'เมื่อเปิดใช้งาน การเพิ่ม/แก้ไข/ลบข้อมูลในแอพจะอัปเดตไปยังสเปรดชีตอัตโนมัติ และข้อมูลที่แก้ไขในสเปรดชีตจะดึงกลับมาหน้าแอพทุก 12 วินาที ยืนยันเปิดใช้งานหรือไม่?',
          'When enabled, changes in the app sync automatically to the spreadsheet, and spreadsheet edits sync back every 12 seconds. Enable now?'
        ),
        async () => {
          try {
            const res = await updateSheetsSettingsRequest({ autoSyncEnabled: true }, user.username);
            setSheetsConfig(res.sheetsConfig);
          } catch (err) {
            showAlert(t('ข้อผิดพลาด', 'Error'), err instanceof Error ? err.message : t('อัปเดตการตั้งค่าไม่สำเร็จ', 'Failed to update settings'), 'error');
          }
        }
      );
    } else {
      updateSheetsSettingsRequest({ autoSyncEnabled: false }, user.username)
        .then((res) => setSheetsConfig(res.sheetsConfig))
        .catch((err) =>
          showAlert(t('ข้อผิดพลาด', 'Error'), err instanceof Error ? err.message : t('อัปเดตการตั้งค่าไม่สำเร็จ', 'Failed to update settings'), 'error')
        );
    }
  };

  const handlePullFromSheetsNow = async () => {
    if (!user) return;
    const token = getGoogleAccessToken();
    if (!token && !serviceAccountStatus.configured) {
      setNeedsGoogleAuth(true);
      showAlert(
        t('ต้องยืนยันตัวตน Google', 'Google Sign-In Required'),
        t('กรุณากด Sign in with Google ก่อนดึงข้อมูล', 'Please sign in with Google before pulling data'),
        'warning'
      );
      return;
    }
    setSheetsSyncing(true);
    try {
      const res = await pullFromGoogleSheetsRequest(user.username, token, true);
      setSheetsConfig(res.sheetsConfig);
      if (res.changed || shouldUseGasTransport()) {
        const snap = await fetchSyncSnapshot(user.username, true);
        applyLatestSnapshot(snap);
      }
      showAlert(t('ซิงค์ข้อมูลสำเร็จ', 'Sync Complete'), res.summary, 'success');
    } catch (err) {
      handleGoogleError(err);
      showAlert(
        t('ดึงข้อมูลไม่สำเร็จ', 'Pull Failed'),
        err instanceof Error ? err.message : t('ไม่สามารถดึงข้อมูลจากสเปรดชีตได้', 'Unable to pull from spreadsheet'),
        'error'
      );
    } finally {
      setSheetsSyncing(false);
    }
  };

  const handlePushToSheetsNow = () => {
    if (!user) return;
    const token = getGoogleAccessToken();
    if (!token && !serviceAccountStatus.configured) {
      setNeedsGoogleAuth(true);
      showAlert(
        t('ต้องยืนยันตัวตน Google', 'Google Sign-In Required'),
        t('กรุณากด Sign in with Google ก่อนส่งข้อมูล', 'Please sign in with Google before pushing data'),
        'warning'
      );
      return;
    }
    showConfirm(
      t('ส่งข้อมูลไปอัปเดตสเปรดชีต', 'Push Data to Spreadsheet'),
      t(
        `ต้องการอัปเดตข้อมูลในสเปรดชีตด้วยข้อมูลล่าสุดจากแอพ (สินค้า ${products.length.toLocaleString('en-US')} รายการ, ลูกค้า ${customers.length} รายการ, ใบเสนอราคา ${quotations.length} ใบ${canAccessBackorders(user.role) ? `, ค้างส่ง ${backorders.length} รายการ` : ''}${user.role === 'Super Admin' ? `, ผู้ใช้งาน ${users.length} บัญชี` : ''}) ใช่หรือไม่?`,
        `Push current app records (${products.length.toLocaleString('en-US')} products, ${customers.length} customers, ${quotations.length} quotes${canAccessBackorders(user.role) ? `, ${backorders.length} backorders` : ''}${user.role === 'Super Admin' ? `, ${users.length} users` : ''}) to the spreadsheet?`
      ),
      async () => {
        setSheetsSyncing(true);
        try {
          const targets: Array<
            'products' | 'customers' | 'quotations' | 'backorders' | 'users'
          > =
            user.role === 'Super Admin'
              ? ['products', 'customers', 'quotations', 'backorders', 'users']
              : canAccessBackorders(user.role)
                ? ['products', 'customers', 'quotations', 'backorders']
                : ['products', 'customers', 'quotations'];
          const res = await pushToGoogleSheetsRequest(targets, user.username, token, true);
          setSheetsConfig(res.sheetsConfig);
          showAlert(t('อัปเดตสเปรดชีตสำเร็จ', 'Updated Spreadsheet'), res.summary, 'success');
        } catch (err) {
          handleGoogleError(err);
          showAlert(
            t('ส่งข้อมูลไม่สำเร็จ', 'Push Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถอัปเดตสเปรดชีตได้', 'Unable to push to spreadsheet'),
            'error'
          );
        } finally {
          setSheetsSyncing(false);
        }
      }
    );
  };

  const handleDisconnectSheetAction = () => {
    if (!user) return;
    showConfirm(
      t('ตัดการเชื่อมต่อสเปรดชีต', 'Disconnect Spreadsheet'),
      t(
        'ต้องการยกเลิกการเชื่อมต่อกับสเปรดชีตนี้ใช่หรือไม่? (ไฟล์ใน Google Drive ของคุณจะไม่ถูกลบ)',
        'Disconnect from this spreadsheet? (Your spreadsheet file in Google Drive will not be deleted.)'
      ),
      async () => {
        try {
          await disconnectGoogleSheetRequest(user.username);
          setSheetsConfig(null);
          showAlert(t('สำเร็จ', 'Done'), t('ตัดการเชื่อมต่อสเปรดชีตแล้ว', 'Spreadsheet disconnected'), 'info');
        } catch (err) {
          showAlert(t('ข้อผิดพลาด', 'Error'), err instanceof Error ? err.message : t('ไม่สามารถตัดการเชื่อมต่อได้', 'Failed to disconnect'), 'error');
        }
      }
    );
  };

  const handleImportBundledCsvAction = () => {
    if (!user) return;
    showConfirm(
      t('นำเข้า Price List 11,777 รายการ', 'Import Bundled 11,777-Item Price List'),
      t(
        'ต้องการนำเข้าข้อมูลสินค้าทั้งหมดจากไฟล์ Price List ที่แนบไว้ใช่หรือไม่? (หากเปิด Auto-Sync อยู่ ระบบจะอัปเดตไปยังสเปรดชีตด้วย)',
        'Import all products from the bundled Price List? (If Auto-Sync is enabled, the spreadsheet will also update.)'
      ),
      async () => {
        setSheetsSyncing(true);
        try {
          const res = await importProductsCsvRequest({ useBundled: true }, user.username);
          setProducts(res.products);
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          applyMutationMeta(res);
          void autoPushToSheets(['products']);
          showAlert(
            t('นำเข้าสำเร็จ', 'Import Complete'),
            t(
              `นำเข้ารายการสินค้า ${res.count.toLocaleString('en-US')} รายการเรียบร้อยแล้ว`,
              `Successfully imported ${res.count.toLocaleString('en-US')} products.`
            ),
            'success'
          );
        } catch (err) {
          showAlert(t('นำเข้าไม่สำเร็จ', 'Import Failed'), err instanceof Error ? err.message : t('ไม่สามารถนำเข้า CSV ได้', 'Failed to import CSV'), 'error');
        } finally {
          setSheetsSyncing(false);
        }
      }
    );
  };

  const handleImportCsvFileAction = (csvText: string, fileName: string) => {
    if (!user) return;
    showConfirm(
      t('นำเข้าสินค้าจากไฟล์ CSV', 'Import Products from CSV'),
      t(
        `ต้องการนำเข้ารายการสินค้าจากไฟล์ "${fileName}" แทนรายการสินค้าเดิมใช่หรือไม่?`,
        `Replace the current catalog with products from "${fileName}"?`
      ),
      async () => {
        setSheetsSyncing(true);
        try {
          const res = await importProductsCsvRequest({ csvText }, user.username);
          setProducts(res.products);
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          applyMutationMeta(res);
          void autoPushToSheets(['products']);
          showAlert(
            t('นำเข้าสำเร็จ', 'Import Complete'),
            t(
              `นำเข้ารายการสินค้า ${res.count.toLocaleString('en-US')} รายการจาก "${fileName}" เรียบร้อยแล้ว`,
              `Imported ${res.count.toLocaleString('en-US')} products from "${fileName}".`
            ),
            'success'
          );
        } catch (err) {
          showAlert(t('นำเข้าไม่สำเร็จ', 'Import Failed'), err instanceof Error ? err.message : t('ไม่สามารถนำเข้า CSV ได้', 'Failed to import CSV'), 'error');
        } finally {
          setSheetsSyncing(false);
        }
      }
    );
  };

  const handleLoginSuccess = (loggedInUser: UserAccount, sessionToken?: string) => {
    setSessionToken(sessionToken);
    clearCachedSnapshot();
    knownHashesRef.current = {};
    seenNotificationIdsRef.current.clear();
    notificationsInitializedRef.current = false;
    deletedAuditLogIdsRef.current.clear();
    auditLogsClearedAtRef.current = null;
    setProducts([]);
    setCustomers([]);
    setQuotations([]);
    setBackorders([]);
    setUsers([]);
    setAssignableUsers([]);
    setNotifications([]);
    setAuditLogs([]);
    setOnlineUsers([]);
    setToasts([]);
    setInitialDataLoaded(false);
    setUser(loggedInUser);
    const restored =
      typeof window !== 'undefined'
        ? loadQuotationDraftFromStorage(window.localStorage, loggedInUser.username)
        : null;
    if (restored) {
      skipNextAutoSaveEffectRef.current = true;
      draftNeedsFlushRef.current = false;
      setIsEditingQuotation(restored.isEditingQuotation);
      setDraft(restored.draft);
      setDraftRestoredAt(restored.savedAt);
      setLastAutoSavedAt(restored.savedAt);
    } else if (!isEditingQuotation) {
      setDraftRestoredAt(null);
      setLastAutoSavedAt(null);
      setDraft((prev) => ({
        ...prev,
        salesContact: resolveSalesContactForUser(loggedInUser),
        salesPhone: resolveSalesPhoneForUser(loggedInUser),
      }));
    }
    try {
      localStorage.setItem('sskUser', JSON.stringify(loggedInUser));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    if (!user) return;
    const currentUsername = user.username;
    showConfirm(t('ออกจากระบบ', 'Sign Out'), t('ต้องการออกจากระบบใช่หรือไม่?', 'Sign out of your account?'), () => {
      void logoutRequest(currentUsername).catch(() => undefined);
      void removePushSubscription(currentUsername);
      clearSessionToken();
      try {
        localStorage.removeItem('sskUser');
      } catch {
        // ignore
      }
      clearCachedSnapshot();
      knownHashesRef.current = {};
      seenNotificationIdsRef.current.clear();
      notificationsInitializedRef.current = false;
      Object.values(undoTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      undoTimersRef.current = {};
      setProducts([]);
      setCustomers([]);
      setQuotations([]);
      setUsers([]);
      setAssignableUsers([]);
      setOnlineUsers([]);
      deletedAuditLogIdsRef.current.clear();
      auditLogsClearedAtRef.current = null;
      setNotifications([]);
      setAuditLogs([]);
      setToasts([]);
      setUndoToasts([]);
      setInitialDataLoaded(false);
      clearAllBackOverlays();
      setNotifDrawerOpen(false);
      void syncAppBadgeSafe(0);
      void clearServiceWorkerBadge();
      setUser(null);
      onSessionCleared?.();
      setBackorders([]);
      draftNeedsFlushRef.current = false;
      setDraftRestoredAt(null);
      setLastAutoSavedAt(null);
      setIsEditingQuotation(false);
      setDraft(createBlankDraft('', lang, ''));
      setIsEditingBackorder(false);
      setBackorderDraft(createBlankBackorderDraft());
      setProductCategoryFilter('');
      setActivePage('home');
    });
  };

  const selectedProductIds = useMemo(
    () => new Set(draft.items.map((it) => it.productId)),
    [draft.items]
  );

  const handleToggleProductSelection = (product: Product, checked: boolean) => {
    if (isEditingQuotation) {
      showAlert(
        t('โหมดแก้ไขใบเสนอราคา', 'Quotation Edit Mode'),
        t(
          `ขณะนี้อยู่ในโหมดแก้ไขใบเสนอราคาเลขที่ ${draft.quoteNumber} ระบบจะไม่ซิงค์รายการจากตารางหลัก หากต้องการเพิ่มสินค้าให้เพิ่มภายในหน้าใบเสนอราคา`,
          `Currently editing quotation ${draft.quoteNumber}. Main catalog checkboxes are locked; add items directly on the Quotation page.`
        ),
        'info'
      );
      return;
    }

    if (checked) {
      setDraft((prev) => {
        if (prev.items.some((it) => it.productId === product.id)) return prev;
        return {
          ...prev,
          items: [
            ...prev.items,
            createQuotationItemFromProduct(
              product,
              prev.paymentTerm,
              getInitialPromoPackQty(product.note, product.pkg, product.unit) // [PROMO_HINT]
            ),
          ],
        };
      });
      return;
    }

    const snap = removeItemWithSnapshot(draft.items, (it) => it.productId === product.id);
    if (!snap.removed) return;
    const removedItem = snap.removed;
    const removedIdx = snap.removedIndex;
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.productId !== product.id),
    }));
    pushUndoToast({
      message: t(`เอาสินค้า "${product.name}" ออกแล้ว`, `Unselected "${product.name}"`),
      messageTh: `เอาสินค้า "${product.name}" ออกแล้ว`,
      messageEn: `Unselected "${product.name}"`,
      durationMs: 6000,
      onUndo: () => {
        setDraft((prev) => {
          if (prev.items.some((it) => it.productId === product.id)) return prev;
          return {
            ...prev,
            items: insertItemAtIndex(prev.items, removedItem, removedIdx),
          };
        });
      },
    });
  };

  const emitInstantAlert = useCallback(
    (params: {
      category: RealtimeNotification['category'];
      actionType: 'create' | 'update' | 'delete';
      targetId?: string;
      targetOwnerUsername?: string;
      targetCreatedBy?: string;
      productId?: string;
      code?: string;
      name?: string;
      title: string;
      message: string;
    }) => {
      if (!user) return;
      const alertId = `ssk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const timestamp = new Date().toISOString();
      const actorDisplayName = user.name || user.username;
      const actionMap: Record<'create' | 'update' | 'delete', RealtimeNotification['action']> = {
        create: 'created',
        update: 'updated',
        delete: 'deleted',
      };
      void broadcastRealtimeAlert({
        id: alertId,
        category: params.category,
        actionType: params.actionType,
        targetId: params.targetId || params.productId || params.code,
        productId: params.productId,
        code: params.code,
        name: params.name,
        title: params.title,
        body: params.message,
        sender: actorDisplayName,
        timestamp,
      });
      void dispatchPushNotification({
        username: user.username,
        actorDisplayName,
        notification: {
          id: alertId,
          category: params.category,
          action: actionMap[params.actionType],
          title: params.title,
          message: params.message,
          targetId: params.targetId || params.productId || params.code,
          targetOwnerUsername: params.targetOwnerUsername,
          targetCreatedBy: params.targetCreatedBy,
          createdAt: timestamp,
        },
      });
    },
    [user]
  );

  const handleCreateProduct = async (data: Partial<Product>) => {
    if (!user) return;
    const trimmedName = String(data.name || '').trim();
    if (!trimmedName) {
      showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุชื่อสินค้า', 'Product name is required'), 'error');
      return;
    }

    if (shouldUseOptimisticBackgroundSave()) {
      const code = String(data.code || '').trim() || '-';
      const optimisticId = `prod-opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const optimisticProduct: Product = {
        id: optimisticId,
        code,
        name: trimmedName,
        pkg: String(data.pkg || '-').trim() || '-',
        unit: String(data.unit || 'ชิ้น').trim() || 'ชิ้น',
        price: Math.max(0, Math.round((Number(data.price) || 0) * 100) / 100),
        discount: normalizeDiscountColumn(data.discount),
        cashPercent: normalizeCashPercentColumn(data.cashPercent),
        note: String(data.note || '-').trim() || '-',
        category: detectCategoryCode(code, trimmedName, String(data.category || '')),
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => [...prev, optimisticProduct]);
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      void syncProductRowToSupabase(optimisticProduct, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'create',
        productId: optimisticId,
        code: optimisticProduct.code,
        name: optimisticProduct.name,
        title: 'เพิ่มสินค้าใหม่',
        message: [optimisticProduct.code, optimisticProduct.name].filter(Boolean).join(' - '),
      });
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('เพิ่มรายการสินค้าเรียบร้อยแล้ว', 'Product added successfully'), 'success');

      void clientMutationQueue.enqueue({
        label: `create-product:${optimisticProduct.name}`,
        execute: () => createProductRequest(data, user.username),
        onSuccess: (res) => {
          setProducts((prev) =>
            prev.map((p) => (p.id === optimisticId ? res.product : p))
          );
          applyMutationMeta(res);
          void syncProductRowToSupabase(res.product, user.name || user.username);
          void autoPushToSheets(['products']);
        },
        onError: (err) => {
          setProducts((prev) => prev.filter((p) => p.id !== optimisticId));
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          showAlert(
            t('ซิงค์สินค้าไม่สำเร็จ', 'Product Sync Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถเพิ่มสินค้าได้ ระบบได้ย้อนกลับรายการแล้ว', 'Failed to create product; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await createProductRequest(data, user.username);
      setProducts((prev) => [...prev, res.product]);
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      applyMutationMeta(res);
      void syncProductRowToSupabase(res.product, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'create',
        productId: res.product.id,
        code: res.product.code,
        name: res.product.name,
        title: 'เพิ่มสินค้าใหม่',
        message: [res.product.code, res.product.name].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(['products']);
      void refreshAfterMutationIfNoWs();
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('เพิ่มรายการสินค้าเรียบร้อยแล้ว', 'Product added successfully'), 'success');
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถเพิ่มสินค้าได้', 'Failed to create product'),
        'error'
      );
    }
  };

  const handleUpdateProduct = async (id: string, data: Partial<Product>) => {
    if (!user) return;
    if (shouldUseOptimisticBackgroundSave()) {
      const previousProduct = products.find((p) => p.id === id);
      if (!previousProduct) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('ไม่พบรายการสินค้า', 'Product not found'), 'error');
        return;
      }
      const nextCode = data.code !== undefined ? String(data.code).trim() || '-' : previousProduct.code;
      const nextName = data.name !== undefined ? String(data.name).trim() || previousProduct.name : previousProduct.name;
      const optimisticProduct: Product = {
        ...previousProduct,
        code: nextCode,
        name: nextName,
        pkg: data.pkg !== undefined ? String(data.pkg).trim() || '-' : previousProduct.pkg,
        unit: data.unit !== undefined ? String(data.unit).trim() || 'ชิ้น' : previousProduct.unit,
        price:
          data.price !== undefined
            ? Math.max(0, Math.round((Number(data.price) || 0) * 100) / 100)
            : previousProduct.price,
        discount: data.discount !== undefined ? normalizeDiscountColumn(data.discount) : previousProduct.discount,
        cashPercent:
          data.cashPercent !== undefined ? normalizeCashPercentColumn(data.cashPercent) : previousProduct.cashPercent,
        note: data.note !== undefined ? String(data.note).trim() || '-' : previousProduct.note,
        category: detectCategoryCode(
          nextCode,
          nextName,
          data.category !== undefined ? String(data.category) : previousProduct.category
        ),
        updatedAt: new Date().toISOString(),
      };

      setProducts((prev) => prev.map((p) => (p.id === id ? optimisticProduct : p)));
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      void syncProductRowToSupabase(optimisticProduct, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'update',
        productId: optimisticProduct.id,
        code: optimisticProduct.code,
        name: optimisticProduct.name,
        title: 'อัปเดตรายการสินค้า',
        message: [optimisticProduct.code, optimisticProduct.name].filter(Boolean).join(' - '),
      });
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('แก้ไขรายการสินค้าเรียบร้อยแล้ว', 'Product updated successfully'), 'success');

      void clientMutationQueue.enqueue({
        label: `update-product:${id}`,
        execute: () => updateProductRequest(id, { ...data, code: optimisticProduct.code }, user.username),
        onSuccess: (res) => {
          setProducts((prev) =>
            prev.map((p) => (p.id === id || p.id === res.product.id ? res.product : p))
          );
          applyMutationMeta(res);
          void syncProductRowToSupabase(res.product, user.name || user.username);
          void autoPushToSheets(['products']);
        },
        onError: (err) => {
          setProducts((prev) => prev.map((p) => (p.id === id ? previousProduct : p)));
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          showAlert(
            t('ซิงค์สินค้าไม่สำเร็จ', 'Product Update Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถแก้ไขสินค้าได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to update product; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await updateProductRequest(id, data, user.username);
      setProducts((prev) => prev.map((p) => (p.id === id ? res.product : p)));
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      applyMutationMeta(res);
      void syncProductRowToSupabase(res.product, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'update',
        productId: res.product.id,
        code: res.product.code,
        name: res.product.name,
        title: 'อัปเดตรายการสินค้า',
        message: [res.product.code, res.product.name].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(['products']);
      void refreshAfterMutationIfNoWs();
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('แก้ไขรายการสินค้าเรียบร้อยแล้ว', 'Product updated successfully'), 'success');
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถแก้ไขสินค้าได้', 'Failed to update product'),
        'error'
      );
    }
  };

  const handleDeleteProduct = (product: Product) => {
    if (!user) return;
    showConfirm(
      t('ลบรายการสินค้า', 'Delete Product'),
      t(
        `ต้องการลบสินค้า "${product.name}" (${product.code}) ใช่หรือไม่?`,
        `Delete product "${product.name}" (${product.code})?`
      ),
      async () => {
        if (shouldUseOptimisticBackgroundSave()) {
          const prevProductsSnapshot = [...products];
          setProducts((prev) => prev.filter((p) => p.id !== product.id));
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          void deleteProductRowFromSupabase(product.id);
          emitInstantAlert({
            category: 'product',
            actionType: 'delete',
            productId: product.id,
            code: product.code,
            name: product.name,
            title: 'ลบรายการสินค้า',
            message: [product.code, product.name].filter(Boolean).join(' - '),
          });
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบรายการสินค้าเรียบร้อยแล้ว', 'Product deleted successfully'), 'success');

          pushUndoToast({
            message: t(`ลบสินค้า "${product.name}" แล้ว`, `Deleted product "${product.name}"`),
            messageTh: `ลบสินค้า "${product.name}" แล้ว`,
            messageEn: `Deleted product "${product.name}"`,
            durationMs: 7000,
            onUndo: async () => {
              const beforeRestore = productsRef.current;
              setProducts((prev) => [...prev, product]);
              void clientMutationQueue.enqueue({
                label: `restore-product:${product.id}`,
                execute: () => createProductRequest(product, user.username),
                onSuccess: (res) => {
                  if (res.product) {
                    setProducts((prev) => prev.map((p) => (p.id === product.id ? res.product : p)));
                  }
                  applyMutationMeta(res);
                  void autoPushToSheets(['products']);
                },
                onError: () => {
                  setProducts(beforeRestore);
                },
              });
            },
          });

          void clientMutationQueue.enqueue({
            label: `delete-product:${product.id}`,
            execute: () => deleteProductRequest(product.id, user.username),
            onSuccess: (res) => {
              applyMutationMeta(res);
              void autoPushToSheets(['products']);
            },
            onError: (err) => {
              setProducts(prevProductsSnapshot);
              knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
              showAlert(
                t('ลบสินค้าไม่สำเร็จ', 'Delete Failed'),
                err instanceof Error ? err.message : t('ไม่สามารถลบสินค้าได้ ระบบได้คืนค่ารายการแล้ว', 'Failed to delete product; restored.'),
                'error'
              );
            },
          });
          return;
        }

        try {
          const res = await deleteProductRequest(product.id, user.username);
          setProducts((prev) => prev.filter((p) => p.id !== product.id));
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
          applyMutationMeta(res);
          void deleteProductRowFromSupabase(product.id);
          emitInstantAlert({
            category: 'product',
            actionType: 'delete',
            productId: product.id,
            code: product.code,
            name: product.name,
            title: 'ลบรายการสินค้า',
            message: [product.code, product.name].filter(Boolean).join(' - '),
          });
          void autoPushToSheets(['products']);
          void refreshAfterMutationIfNoWs();
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบรายการสินค้าเรียบร้อยแล้ว', 'Product deleted successfully'), 'success');
        } catch (err) {
          showAlert(
            t('ข้อผิดพลาด', 'Error'),
            err instanceof Error ? err.message : t('ไม่สามารถลบสินค้าได้', 'Failed to delete product'),
            'error'
          );
        }
      }
    );
  };

  const handleCreateCustomProduct = async (
    data: Partial<Product>
  ): Promise<Product | null> => {
    if (!user) return null;
    const trimmedName = String(data.name || '').trim();
    if (!trimmedName) return null;

    if (shouldUseOptimisticBackgroundSave()) {
      const code = String(data.code || '').trim() || '-';
      const optimisticId = `prod-opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const optimisticProduct: Product = {
        id: optimisticId,
        code,
        name: trimmedName,
        pkg: String(data.pkg || '-').trim() || '-',
        unit: String(data.unit || 'ชิ้น').trim() || 'ชิ้น',
        price: Math.max(0, Math.round((Number(data.price) || 0) * 100) / 100),
        discount: normalizeDiscountColumn(data.discount),
        cashPercent: normalizeCashPercentColumn(data.cashPercent),
        note: String(data.note || '-').trim() || '-',
        category: detectCategoryCode(code, trimmedName, String(data.category || '')),
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => [...prev, optimisticProduct]);
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      void syncProductRowToSupabase(optimisticProduct, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'create',
        productId: optimisticId,
        code: optimisticProduct.code,
        name: optimisticProduct.name,
        title: 'เพิ่มสินค้าใหม่',
        message: [optimisticProduct.code, optimisticProduct.name].filter(Boolean).join(' - '),
      });

      void clientMutationQueue.enqueue({
        label: `create-custom-product:${optimisticProduct.name}`,
        execute: () => createProductRequest(data, user.username),
        onSuccess: (res) => {
          setProducts((prev) =>
            prev.map((p) => (p.id === optimisticId ? res.product : p))
          );
          applyMutationMeta(res);
          void syncProductRowToSupabase(res.product, user.name || user.username);
          void autoPushToSheets(['products']);
        },
        onError: () => {
          setProducts((prev) => prev.filter((p) => p.id !== optimisticId));
          knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
        },
      });

      return optimisticProduct;
    }

    try {
      const res = await createProductRequest(data, user.username);
      setProducts((prev) => [...prev, res.product]);
      knownHashesRef.current = { ...knownHashesRef.current, products: undefined };
      applyMutationMeta(res);
      void syncProductRowToSupabase(res.product, user.name || user.username);
      emitInstantAlert({
        category: 'product',
        actionType: 'create',
        productId: res.product.id,
        code: res.product.code,
        name: res.product.name,
        title: 'เพิ่มสินค้าใหม่',
        message: [res.product.code, res.product.name].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(['products']);
      void refreshAfterMutationIfNoWs();
      return res.product;
    } catch {
      return null;
    }
  };

  const handleSaveQuotation = async () => {
    if (!user) return;
    const totals = calculateQuotationTotals(draft.items, draft.includeVat);

    if (shouldUseOptimisticBackgroundSave()) {
      const quoteNumber = String(draft.quoteNumber || '').trim();
      const customerName = String(draft.customerName || '').trim();
      if (!quoteNumber) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุเลขที่ใบเสนอราคา', 'Quotation number is required'), 'error');
        return;
      }
      if (!customerName) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุชื่อลูกค้า', 'Customer name is required'), 'error');
        return;
      }
      if (!Array.isArray(draft.items) || draft.items.length === 0) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาเลือกรายการสินค้าอย่างน้อย 1 รายการ', 'Please add at least 1 product item'), 'error');
        return;
      }

      const prevQuotationsSnapshot = quotationsRef.current;
      const prevCustomersSnapshot = customersRef.current;
      const prevDraftSnapshot: QuotationDraft = { ...draft, items: [...draft.items] };
      const wasEditing = isEditingQuotation;

      if (!wasEditing && prevQuotationsSnapshot.some((q) => q.quoteNumber === quoteNumber)) {
        const nextNum = getNextQuoteNumber(prevQuotationsSnapshot.map((q) => q.quoteNumber));
        setDraft((prev) => ({ ...prev, quoteNumber: nextNum }));
        showAlert(
          t('อัปเดตเลขที่ใบเสนอราคา', 'Quotation Number Updated'),
          t(
            `เลขที่ใบเสนอราคา ${quoteNumber} ถูกใช้งานแล้ว กรุณาใช้เลขที่ใหม่ ${nextNum}`,
            `Quotation ${quoteNumber} already exists. Updated to ${nextNum}.`
          ),
          'warning'
        );
        return;
      }

      const existingQuote = prevQuotationsSnapshot.find((q) => q.quoteNumber === quoteNumber);
      const existingCustomer = prevCustomersSnapshot.find(
        (c) =>
          (draft.customerId && c.code.toLowerCase() === draft.customerId.trim().toLowerCase()) ||
          c.name.toLowerCase() === customerName.toLowerCase()
      );
      let resolvedCustomerCode =
        String(draft.customerId || '').trim() || existingCustomer?.code || '';
      if (!resolvedCustomerCode) {
        const usedCodes = new Set(
          prevCustomersSnapshot.map((c) => c.code.trim().toUpperCase())
        );
        let n = prevCustomersSnapshot.length + 1;
        resolvedCustomerCode = `CUST-${String(n).padStart(3, '0')}`;
        while (usedCodes.has(resolvedCustomerCode.toUpperCase())) {
          n += 1;
          resolvedCustomerCode = `CUST-${String(n).padStart(3, '0')}`;
        }
      }
      const nowIso = new Date().toISOString();
      const optimisticRecord: QuotationRecord = {
        quoteNumber,
        date: String(draft.date || '').trim(),
        customerId: resolvedCustomerCode,
        customerName,
        customerBranch: String(draft.customerBranch || '').trim(),
        customerAddress: String(draft.customerAddress || '').trim(),
        customerTaxId: String(draft.customerTaxId || '').trim(),
        customerContact: String(draft.customerContact || '').trim(),
        customerShipping: String(draft.customerShipping || '').trim(),
        validDays: normalizeValidDaysValue(draft.validDays || '30'),
        paymentTerm: normalizePaymentTermValue(draft.paymentTerm || '30'),
        salesContact: existingQuote
          ? existingQuote.salesContact || draft.salesContact
          : draft.salesContact || resolveSalesContactForUser(user),
        salesPhone: existingQuote
          ? existingQuote.salesPhone || draft.salesPhone
          : draft.salesPhone || resolveSalesPhoneForUser(user),
        note: String(draft.note || '').trim(),
        internalNote: String(draft.internalNote || '').trim(),
        includeVat: Boolean(draft.includeVat),
        grandTotal: Math.round(totals.grandTotal * 100) / 100,
        items: draft.items.map((item) => ({ ...item })),
        updatedBy: user.username,
        updatedAt: nowIso,
      };

      const optimisticQuotations = upsertQuotationList(prevQuotationsSnapshot, optimisticRecord);
      setQuotations(optimisticQuotations);

      if (!existingCustomer) {
        const optimisticCustomer: Customer = {
          id: `cust-opt-${Date.now()}`,
          code: resolvedCustomerCode,
          name: customerName,
          branch: optimisticRecord.customerBranch || '',
          address: optimisticRecord.customerAddress,
          taxId: optimisticRecord.customerTaxId,
          phone: optimisticRecord.customerContact,
          shipping: optimisticRecord.customerShipping,
          paymentTerm: optimisticRecord.paymentTerm,
          updatedAt: nowIso,
        };
        setCustomers((prev) => [...prev, optimisticCustomer]);
      } else {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === existingCustomer.id
              ? {
                  ...c,
                  branch: optimisticRecord.customerBranch || c.branch || '',
                  address: optimisticRecord.customerAddress || c.address,
                  taxId: optimisticRecord.customerTaxId || c.taxId,
                  phone: optimisticRecord.customerContact || c.phone,
                  shipping: optimisticRecord.customerShipping || c.shipping,
                  paymentTerm: optimisticRecord.paymentTerm || c.paymentTerm,
                  updatedAt: nowIso,
                }
              : c
          )
        );
      }

      knownHashesRef.current = {
        ...knownHashesRef.current,
        quotations: undefined,
        customers: undefined,
      };
      emitInstantAlert({
        category: 'quotation',
        actionType: wasEditing ? 'update' : 'create',
        targetId: optimisticRecord.quoteNumber,
        title: wasEditing ? 'แก้ไขใบเสนอราคา' : 'สร้างใบเสนอราคาใหม่',
        message: [optimisticRecord.quoteNumber, optimisticRecord.customerName].filter(Boolean).join(' - '),
      });

      draftNeedsFlushRef.current = false;
      if (typeof window !== 'undefined') {
        clearQuotationDraftFromStorage(window.localStorage, user.username);
      }
      setDraftRestoredAt(null);
      setLastAutoSavedAt(null);

      if (wasEditing) {
        showAlert(
          t('บันทึกการแก้ไขสำเร็จ', 'Changes Saved'),
          t(
            `บันทึกการแก้ไขใบเสนอราคาเลขที่ ${quoteNumber} เรียบร้อยแล้ว`,
            `Updated quotation ${quoteNumber} successfully.`
          ),
          'success'
        );
      } else {
        const nextNum = getNextQuoteNumber(optimisticQuotations.map((q) => q.quoteNumber));
        setDraft(
          createBlankDraft(
            nextNum,
            lang,
            resolveSalesContactForUser(user),
            resolveSalesPhoneForUser(user)
          )
        );
        showAlert(
          t('บันทึกสำเร็จ', 'Saved'),
          t(
            `บันทึกใบเสนอราคาเลขที่ ${optimisticRecord.quoteNumber} เรียบร้อยแล้ว และเตรียมเลขที่ใหม่ให้แล้ว`,
            `Saved quotation ${optimisticRecord.quoteNumber} and prepared the next number.`
          ),
          'success'
        );
      }

      void clientMutationQueue.enqueue({
        label: `save-quotation:${quoteNumber}`,
        execute: () =>
          saveQuotationRequest(
            {
              ...prevDraftSnapshot,
              grandTotal: totals.grandTotal,
            },
            user.username,
            !wasEditing
          ),
        onSuccess: (res) => {
          const rawQuotations = Array.isArray(res.quotations)
            ? res.quotations
            : upsertQuotationList(quotationsRef.current, res.quotation);
          const serverQuotations = mergeQuotationsPreservingOmittedInternalNote(
            [optimisticRecord, ...quotationsRef.current],
            rawQuotations
          );
          setQuotations(serverQuotations);
          if (Array.isArray(res.customers)) {
            setCustomers(res.customers);
          }
          applyMutationMeta(res);
          void autoPushToSheets(['quotations', 'customers']);
        },
        onError: (err) => {
          setQuotations(prevQuotationsSnapshot);
          setCustomers(prevCustomersSnapshot);
          knownHashesRef.current = {
            ...knownHashesRef.current,
            quotations: undefined,
            customers: undefined,
          };
          if (err instanceof ApiRequestError && err.conflict && err.nextQuoteNumber) {
            setIsEditingQuotation(wasEditing);
            setDraft({ ...prevDraftSnapshot, quoteNumber: err.nextQuoteNumber });
            showAlert(t('อัปเดตเลขที่ใบเสนอราคา', 'Quotation Number Updated'), err.message, 'warning');
            return;
          }
          setIsEditingQuotation(wasEditing);
          setDraft(prevDraftSnapshot);
          showAlert(
            t('ซิงค์ใบเสนอราคาไม่สำเร็จ', 'Quotation Sync Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถบันทึกใบเสนอราคาได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to save quotation; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await saveQuotationRequest(
        {
          ...draft,
          grandTotal: totals.grandTotal,
        },
        user.username,
        !isEditingQuotation
      );
      const rawNextQuotations = Array.isArray(res.quotations)
        ? res.quotations
        : upsertQuotationList(quotationsRef.current, res.quotation);
      const savedFallback: QuotationRecord = {
        ...res.quotation,
        internalNote: String(draft.internalNote || '').trim(),
      };
      const nextQuotations = mergeQuotationsPreservingOmittedInternalNote(
        [savedFallback, ...quotationsRef.current],
        rawNextQuotations
      );
      setQuotations(nextQuotations);
      if (Array.isArray(res.customers)) {
        setCustomers(res.customers);
      }
      applyMutationMeta(res);
      emitInstantAlert({
        category: 'quotation',
        actionType: isEditingQuotation ? 'update' : 'create',
        targetId: res.quotation.quoteNumber,
        title: isEditingQuotation ? 'แก้ไขใบเสนอราคา' : 'สร้างใบเสนอราคาใหม่',
        message: [res.quotation.quoteNumber, res.quotation.customerName].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(['quotations', 'customers']);
      void refreshAfterMutationIfNoWs();
      draftNeedsFlushRef.current = false;
      if (typeof window !== 'undefined') {
        clearQuotationDraftFromStorage(window.localStorage, user.username);
      }
      setDraftRestoredAt(null);
      setLastAutoSavedAt(null);

      if (isEditingQuotation) {
        showAlert(
          t('บันทึกการแก้ไขสำเร็จ', 'Changes Saved'),
          t(
            `บันทึกการแก้ไขใบเสนอราคาเลขที่ ${draft.quoteNumber} เรียบร้อยแล้ว`,
            `Updated quotation ${draft.quoteNumber} successfully.`
          ),
          'success'
        );
      } else {
        const nextNum =
          res.nextQuoteNumber ||
          getNextQuoteNumber(nextQuotations.map((q) => q.quoteNumber));
        setDraft(
          createBlankDraft(
            nextNum,
            lang,
            resolveSalesContactForUser(user),
            resolveSalesPhoneForUser(user)
          )
        );
        showAlert(
          t('บันทึกสำเร็จ', 'Saved'),
          t(
            `บันทึกใบเสนอราคาเลขที่ ${res.quotation.quoteNumber} เรียบร้อยแล้ว และเตรียมเลขที่ใหม่ให้แล้ว`,
            `Saved quotation ${res.quotation.quoteNumber} and prepared the next number.`
          ),
          'success'
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.conflict && err.nextQuoteNumber) {
        setDraft((prev) => ({ ...prev, quoteNumber: err.nextQuoteNumber! }));
        showAlert(t('อัปเดตเลขที่ใบเสนอราคา', 'Quotation Number Updated'), err.message, 'warning');
        return;
      }
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถบันทึกใบเสนอราคาได้', 'Failed to save quotation'),
        'error'
      );
    }
  };

  const handleClearQuotation = () => {
    const prevSnapshot: QuotationDraft = {
      ...draft,
      items: [...draft.items],
    };
    const hasContent = hasMeaningfulQuotationDraft(prevSnapshot, isEditingQuotation);

    if (!hasContent) return;

    draftNeedsFlushRef.current = false;
    setDraftRestoredAt(null);
    setLastAutoSavedAt(null);
    if (typeof window !== 'undefined' && user?.username) {
      clearQuotationDraftFromStorage(window.localStorage, user.username);
    }

    if (isEditingQuotation) {
      setDraft((prev) => ({ ...prev, items: [] }));
    } else {
      const nextNum = getNextQuoteNumber(quotations.map((q) => q.quoteNumber));
      setDraft(
        createBlankDraft(
          nextNum,
          lang,
          resolveSalesContactForUser(user),
          resolveSalesPhoneForUser(user)
        )
      );
    }

    pushUndoToast({
      message: t('ล้างข้อมูลในใบเสนอราคาแล้ว', 'Cleared quotation draft'),
      messageTh: 'ล้างข้อมูลในใบเสนอราคาแล้ว',
      messageEn: 'Cleared quotation draft',
      durationMs: 6500,
      onUndo: () => {
        setDraft(prevSnapshot);
      },
    });
  };

  const handleExitEditMode = () => {
    showConfirm(
      t('ออกจากโหมดแก้ไข', 'Exit Edit Mode'),
      t(
        `ต้องการออกจากโหมดแก้ไขใบเสนอราคาเลขที่ ${draft.quoteNumber} และสร้างใบใหม่ใช่หรือไม่?`,
        `Exit editing quotation ${draft.quoteNumber} and start a new draft?`
      ),
      () => {
        draftNeedsFlushRef.current = false;
        setDraftRestoredAt(null);
        setLastAutoSavedAt(null);
        if (typeof window !== 'undefined' && user?.username) {
          clearQuotationDraftFromStorage(window.localStorage, user.username);
        }
        setIsEditingQuotation(false);
        const nextNum = getNextQuoteNumber(quotations.map((q) => q.quoteNumber));
        setDraft(
          createBlankDraft(
            nextNum,
            lang,
            resolveSalesContactForUser(user),
            resolveSalesPhoneForUser(user)
          )
        );
      }
    );
  };

  const handleEditQuotationFromHistory = (record: QuotationRecord) => {
    setDraftRestoredAt(null);
    setIsEditingQuotation(true);
    const savedContact = String(record.salesContact || '').trim();
    const savedPhone = String(record.salesPhone || '').trim();
    const fallbackPhone =
      !savedPhone && savedContact && savedContact === resolveSalesContactForUser(user)
        ? resolveSalesPhoneForUser(user)
        : '';
    setDraft({
      quoteNumber: record.quoteNumber,
      date: record.date,
      customerId: record.customerId,
      customerName: record.customerName,
      customerBranch: record.customerBranch || '',
      customerAddress: record.customerAddress,
      customerTaxId: record.customerTaxId,
      customerContact: record.customerContact,
      customerShipping: record.customerShipping,
      validDays: normalizeValidDaysValue(record.validDays || '30'),
      paymentTerm: normalizePaymentTermValue(record.paymentTerm),
      salesContact: savedContact,
      salesPhone: savedPhone || fallbackPhone,
      note: record.note || '',
      internalNote: record.internalNote || '',
      includeVat: Boolean(record.includeVat),
      items: JSON.parse(JSON.stringify(record.items || [])),
    });
    navigateToPage('quotation');
  };



  const handleConvertQuotationToBackorder = (
    record: QuotationRecord,
    selectedItems: SelectedCopyItem[],
    meta: { poNumber: string; date: string }
  ) => {
    if (!user || !canAccessBackorders(user.role)) return;
    setIsEditingBackorder(false);
    setBackorderDraft(
      buildBackorderDraftFieldsFromSelection(record, selectedItems, meta)
    );
    navigateToPage('backorders');
    showAlert(
      t('เตรียมรายการค้างส่งแล้ว', 'Backorder Draft Ready'),
      t(
        `นำเข้า ${selectedItems.length} รายการจากใบ ${record.quoteNumber} ไปยังหน้ารายการค้างส่งแล้ว กรุณาตรวจสอบและกดบันทึก`,
        `Imported ${selectedItems.length} items from ${record.quoteNumber} to backorder entry.`
      ),
      'info'
    );
  };

  const handleDeleteQuotation = (record: QuotationRecord) => {
    if (!user) return;
    showConfirm(
      t('ลบประวัติใบเสนอราคา', 'Delete Quotation'),
      t(`ต้องการลบประวัติใบเสนอราคาเลขที่ ${record.quoteNumber} ใช่หรือไม่?`, `Delete quotation ${record.quoteNumber} from history?`),
      async () => {
        if (shouldUseOptimisticBackgroundSave()) {
          const prevQuotationsSnapshot = quotationsRef.current;
          const remaining = prevQuotationsSnapshot.filter((q) => q.quoteNumber !== record.quoteNumber);
          setQuotations(remaining);
          knownHashesRef.current = { ...knownHashesRef.current, quotations: undefined };
          emitInstantAlert({
            category: 'quotation',
            actionType: 'delete',
            targetId: record.quoteNumber,
            title: 'ลบใบเสนอราคา',
            message: [record.quoteNumber, record.customerName].filter(Boolean).join(' - '),
          });
          if (isEditingQuotation && draft.quoteNumber === record.quoteNumber) {
            draftNeedsFlushRef.current = false;
            setDraftRestoredAt(null);
            setLastAutoSavedAt(null);
            clearQuotationDraftFromStorage(window.localStorage, user.username);
            setIsEditingQuotation(false);
            setDraft(
              createBlankDraft(
                getNextQuoteNumber(remaining.map((q) => q.quoteNumber)),
                lang,
                resolveSalesContactForUser(user),
                resolveSalesPhoneForUser(user)
              )
            );
          }
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบประวัติใบเสนอราคาเรียบร้อยแล้ว', 'Quotation record deleted'), 'success');

          void clientMutationQueue.enqueue({
            label: `delete-quotation:${record.quoteNumber}`,
            execute: () => deleteQuotationRequest(record.quoteNumber, user.username),
            onSuccess: (res) => {
              if (Array.isArray(res.quotations)) {
                setQuotations((prev) =>
                  mergeQuotationsPreservingOmittedInternalNote(prev, res.quotations!)
                );
              }
              applyMutationMeta(res);
              void autoPushToSheets(['quotations']);
            },
            onError: (err) => {
              setQuotations(prevQuotationsSnapshot);
              knownHashesRef.current = { ...knownHashesRef.current, quotations: undefined };
              showAlert(
                t('ลบใบเสนอราคาไม่สำเร็จ', 'Delete Failed'),
                err instanceof Error ? err.message : t('ไม่สามารถลบใบเสนอราคาได้ ระบบได้คืนค่ารายการแล้ว', 'Failed to delete quotation; restored.'),
                'error'
              );
            },
          });

          pushUndoToast({
            message: t(`ลบใบเสนอราคา ${record.quoteNumber} แล้ว`, `Deleted quotation ${record.quoteNumber}`),
            messageTh: `ลบใบเสนอราคา ${record.quoteNumber} แล้ว`,
            messageEn: `Deleted quotation ${record.quoteNumber}`,
            durationMs: 7000,
            onUndo: async () => {
              const beforeRestore = quotationsRef.current;
              setQuotations(upsertQuotationList(beforeRestore, record));
              void clientMutationQueue.enqueue({
                label: `restore-quotation:${record.quoteNumber}`,
                execute: () => saveQuotationRequest({ ...record }, user.username, true),
                onSuccess: (restored) => {
                  const rawList = Array.isArray(restored.quotations)
                    ? restored.quotations
                    : upsertQuotationList(quotationsRef.current, restored.quotation);
                  setQuotations(
                    mergeQuotationsPreservingOmittedInternalNote(
                      [record, ...quotationsRef.current],
                      rawList
                    )
                  );
                  applyMutationMeta(restored);
                  void autoPushToSheets(['quotations']);
                },
                onError: () => {
                  setQuotations(beforeRestore);
                },
              });
            },
          });
          return;
        }

        try {
          const res = await deleteQuotationRequest(record.quoteNumber, user.username);
          if (Array.isArray(res.quotations)) {
            setQuotations((prev) =>
              mergeQuotationsPreservingOmittedInternalNote(prev, res.quotations!)
            );
          } else {
            setQuotations((prev) => prev.filter((q) => q.quoteNumber !== record.quoteNumber));
          }
          applyMutationMeta(res);
          emitInstantAlert({
            category: 'quotation',
            actionType: 'delete',
            targetId: record.quoteNumber,
            title: 'ลบใบเสนอราคา',
            message: [record.quoteNumber, record.customerName].filter(Boolean).join(' - '),
          });
          void autoPushToSheets(['quotations']);
          void refreshAfterMutationIfNoWs();
          if (isEditingQuotation && draft.quoteNumber === record.quoteNumber) {
            draftNeedsFlushRef.current = false;
            setDraftRestoredAt(null);
            setLastAutoSavedAt(null);
            clearQuotationDraftFromStorage(window.localStorage, user.username);
            setIsEditingQuotation(false);
            setDraft(
              createBlankDraft(
                getNextQuoteNumber(
                  (Array.isArray(res.quotations)
                    ? res.quotations
                    : quotations.filter((q) => q.quoteNumber !== record.quoteNumber)
                  ).map((q) => q.quoteNumber)
                ),
                lang,
                resolveSalesContactForUser(user),
                resolveSalesPhoneForUser(user)
              )
            );
          }
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบประวัติใบเสนอราคาเรียบร้อยแล้ว', 'Quotation record deleted'), 'success');
          pushUndoToast({
            message: t(`ลบใบเสนอราคา ${record.quoteNumber} แล้ว`, `Deleted quotation ${record.quoteNumber}`),
            messageTh: `ลบใบเสนอราคา ${record.quoteNumber} แล้ว`,
            messageEn: `Deleted quotation ${record.quoteNumber}`,
            durationMs: 7000,
            onUndo: async () => {
              const restored = await saveQuotationRequest(
                { ...record },
                user.username,
                true
              );
              const rawList = Array.isArray(restored.quotations)
                ? restored.quotations
                : upsertQuotationList(quotationsRef.current, restored.quotation);
              setQuotations(
                mergeQuotationsPreservingOmittedInternalNote(
                  [record, ...quotationsRef.current],
                  rawList
                )
              );
              applyMutationMeta(restored);
              void autoPushToSheets(['quotations']);
              void refreshAfterMutationIfNoWs();
            },
          });
        } catch (err) {
          showAlert(
            t('ข้อผิดพลาด', 'Error'),
            err instanceof Error ? err.message : t('ไม่สามารถลบใบเสนอราคาได้', 'Failed to delete quotation'),
            'error'
          );
        }
      }
    );
  };

  const handleSaveCustomer = async (
    customer: Partial<Customer>,
    options?: { syncQuotationsMode?: CustomerQuotationSyncMode }
  ) => {
    if (!user) return;
    const requestedSyncMode: CustomerQuotationSyncMode =
      options?.syncQuotationsMode ?? 'fill_and_changed';
    if (shouldUseOptimisticBackgroundSave()) {
      const rawCode = String(customer.code || '').trim();
      const rawName = String(customer.name || '').trim();
      if (!rawName && !rawCode) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุชื่อลูกค้า', 'Customer name is required'), 'error');
        return;
      }
      const prevCustomersSnapshot = customersRef.current;
      const prevQuotationsSnapshot = quotationsRef.current;
      const prevBackordersSnapshot = backordersRef.current;
      const existingCustomer = prevCustomersSnapshot.find(
        (c) =>
          (customer.id && c.id === customer.id) ||
          (rawCode && c.code.toLowerCase() === rawCode.toLowerCase()) ||
          (rawName && c.name.toLowerCase() === rawName.toLowerCase())
      );
      const generatedCode =
        rawCode ||
        existingCustomer?.code ||
        `CUST-${String(prevCustomersSnapshot.length + 1).padStart(3, '0')}`;
      const optimisticId = existingCustomer?.id || `cust-opt-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const nextOwnerValue = canAssignCustomerOwners(user.role)
        ? customer.ownerUsername !== undefined
          ? String(customer.ownerUsername || '').trim()
          : existingCustomer?.ownerUsername
        : existingCustomer?.ownerUsername || user.username;
      const optimisticCustomer: Customer = {
        id: optimisticId,
        code: generatedCode,
        name: rawName || existingCustomer?.name || generatedCode,
        branch: customer.branch !== undefined ? String(customer.branch || '').trim() : existingCustomer?.branch || '',
        address: customer.address !== undefined ? String(customer.address || '').trim() : existingCustomer?.address || '',
        taxId: customer.taxId !== undefined ? String(customer.taxId || '').trim() : existingCustomer?.taxId || '',
        phone: customer.phone !== undefined ? String(customer.phone || '').trim() : existingCustomer?.phone || '',
        shipping: customer.shipping !== undefined ? String(customer.shipping || '').trim() : existingCustomer?.shipping || '',
        paymentTerm: normalizePaymentTermValue(
          customer.paymentTerm !== undefined && String(customer.paymentTerm).trim() !== ''
            ? customer.paymentTerm
            : existingCustomer?.paymentTerm || '30'
        ),
        ...(nextOwnerValue ? { ownerUsername: nextOwnerValue } : {}),
        updatedAt: nowIso,
      };
      const optimisticOwnerChanged =
        Boolean(existingCustomer) &&
        canAssignCustomerOwners(user.role) &&
        normalizeOwnerKey(existingCustomer?.ownerUsername) !==
          normalizeOwnerKey(optimisticCustomer.ownerUsername);
      const syncQuotationsMode: CustomerQuotationSyncMode = existingCustomer
        ? requestedSyncMode
        : 'none';
      const shouldUpdateQuotations =
        Boolean(existingCustomer) && (optimisticOwnerChanged || syncQuotationsMode !== 'none');

      setCustomers((prev) =>
        existingCustomer
          ? prev.map((c) => (c.id === existingCustomer.id ? optimisticCustomer : c))
          : [...prev, optimisticCustomer]
      );
      let optMovedQuotes = 0;
      let optSyncedQuotes = 0;
      let optMovedBackorders = 0;
      if (shouldUpdateQuotations && existingCustomer) {
        const matchTargets = [existingCustomer, optimisticCustomer];
        const nextQuotations = prevQuotationsSnapshot.map((q) => {
          if (!matchTargets.some((cust) => doesRecordBelongToCustomer(q, cust))) return q;
          let nextQ = q;
          let touched = false;
          if (syncQuotationsMode !== 'none') {
            const syncResult = syncCustomerFieldsToQuotation(
              nextQ,
              existingCustomer,
              optimisticCustomer,
              syncQuotationsMode
            );
            if (syncResult.changed) {
              nextQ = syncResult.quotation;
              optSyncedQuotes += 1;
              touched = true;
            }
          }
          if (optimisticOwnerChanged) {
            nextQ = { ...nextQ };
            if (optimisticCustomer.ownerUsername) nextQ.ownerUsername = optimisticCustomer.ownerUsername;
            else delete nextQ.ownerUsername;
            optMovedQuotes += 1;
            touched = true;
          }
          return touched ? { ...nextQ, updatedAt: nowIso } : q;
        });
        if (optSyncedQuotes > 0 || optMovedQuotes > 0) {
          setQuotations(nextQuotations);
        }
        if (optimisticOwnerChanged && canViewBackorderRecords(user.role)) {
          const nextBackorders = prevBackordersSnapshot.map((b) => {
            if (!matchTargets.some((cust) => doesRecordBelongToCustomer(b, cust))) return b;
            optMovedBackorders += 1;
            const nextB: BackorderRecord = { ...b, updatedAt: nowIso };
            if (optimisticCustomer.ownerUsername) nextB.ownerUsername = optimisticCustomer.ownerUsername;
            else delete nextB.ownerUsername;
            return nextB;
          });
          if (optMovedBackorders > 0) {
            setBackorders(nextBackorders);
          }
        }
        knownHashesRef.current = {
          ...knownHashesRef.current,
          customers: undefined,
          ...(optSyncedQuotes > 0 || optMovedQuotes > 0 ? { quotations: undefined } : {}),
          ...(optimisticOwnerChanged ? { backorders: undefined } : {}),
        };
      } else {
        knownHashesRef.current = { ...knownHashesRef.current, customers: undefined };
      }
      emitInstantAlert({
        category: 'customer',
        actionType: customer.id ? 'update' : 'create',
        targetId: optimisticCustomer.id || optimisticCustomer.code,
        title: customer.id ? 'อัปเดตข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่',
        message: [optimisticCustomer.code, optimisticCustomer.name].filter(Boolean).join(' - '),
      });
      const optDetailsTh: string[] = [];
      const optDetailsEn: string[] = [];
      if (optimisticOwnerChanged && (optMovedQuotes > 0 || optMovedBackorders > 0)) {
        optDetailsTh.push(`ย้ายใบเสนอราคา ${optMovedQuotes} ฉบับ, ค้างส่ง ${optMovedBackorders} รายการ`);
        optDetailsEn.push(`${optMovedQuotes} quotations, ${optMovedBackorders} backorders moved`);
      }
      if (optSyncedQuotes > 0) {
        optDetailsTh.push(`อัปเดตข้อมูลลูกค้าในใบเสนอราคา ${optSyncedQuotes} ใบ`);
        optDetailsEn.push(`updated customer info in ${optSyncedQuotes} quotations`);
      }
      showAlert(
        t('บันทึกสำเร็จ', 'Saved'),
        optDetailsTh.length > 0
          ? t(
              `บันทึกข้อมูลลูกค้าเรียบร้อยแล้ว (${optDetailsTh.join(' • ')})`,
              `Customer saved (${optDetailsEn.join(', ')})`
            )
          : t('บันทึกข้อมูลลูกค้าเรียบร้อยแล้ว', 'Customer saved successfully'),
        'success'
      );

      void clientMutationQueue.enqueue({
        label: `upsert-customer:${optimisticCustomer.name}`,
        execute: () => upsertCustomerRequest(customer, user.username, options),
        onSuccess: (res) => {
          if (Array.isArray(res.customers)) {
            setCustomers(res.customers);
          } else if (res.customer) {
            setCustomers((prev) =>
              prev.map((c) =>
                c.id === optimisticId || c.id === res.customer.id ? res.customer : c
              )
            );
          }
          if (Array.isArray(res.quotations)) {
            setQuotations((prev) =>
              mergeQuotationsPreservingOmittedInternalNote(prev, res.quotations!)
            );
          }
          if (Array.isArray(res.backorders) && canViewBackorderRecords(user.role)) {
            setBackorders((prev) =>
              mergeBackordersPreservingOmittedImages(prev, res.backorders!)
            );
          }
          applyMutationMeta(res);
          const ownerMoved = Boolean(res.ownerChanged || optimisticOwnerChanged);
          const quotesSynced = Number(res.syncedQuotationsCount || 0) > 0 || optSyncedQuotes > 0;
          void autoPushToSheets(
            ownerMoved
              ? ['customers', 'quotations', 'backorders']
              : quotesSynced
                ? ['customers', 'quotations']
                : ['customers']
          );
        },
        onError: (err) => {
          setCustomers(prevCustomersSnapshot);
          if (shouldUpdateQuotations) {
            setQuotations(prevQuotationsSnapshot);
          }
          if (optimisticOwnerChanged) {
            setBackorders(prevBackordersSnapshot);
          }
          knownHashesRef.current = {
            ...knownHashesRef.current,
            customers: undefined,
            ...(shouldUpdateQuotations ? { quotations: undefined } : {}),
            ...(optimisticOwnerChanged ? { backorders: undefined } : {}),
          };
          showAlert(
            t('ซิงค์ลูกค้าไม่สำเร็จ', 'Customer Sync Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถบันทึกข้อมูลลูกค้าได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to save customer; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await upsertCustomerRequest(customer, user.username, options);
      if (Array.isArray(res.customers)) {
        setCustomers(res.customers);
      } else if (res.customer) {
        setCustomers((prev) => {
          const exists = prev.some((c) => c.id === res.customer.id);
          return exists
            ? prev.map((c) => (c.id === res.customer.id ? res.customer : c))
            : [...prev, res.customer];
        });
      }
      if (Array.isArray(res.quotations)) {
        setQuotations((prev) =>
          mergeQuotationsPreservingOmittedInternalNote(prev, res.quotations!)
        );
      }
      if (Array.isArray(res.backorders) && canViewBackorderRecords(user.role)) {
        setBackorders((prev) =>
          mergeBackordersPreservingOmittedImages(prev, res.backorders!)
        );
      }
      applyMutationMeta(res);
      const movedQuotes = Number(res.updatedQuotationsCount || 0);
      const movedBackorders = Number(res.updatedBackordersCount || 0);
      const syncedQuotes = Number(res.syncedQuotationsCount || 0);
      emitInstantAlert({
        category: 'customer',
        actionType: customer.id ? 'update' : 'create',
        targetId: res.customer?.id || customer.id || customer.code,
        title: customer.id ? 'อัปเดตข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่',
        message: [customer.code || res.customer?.code, customer.name || res.customer?.name].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(
        res.ownerChanged
          ? ['customers', 'quotations', 'backorders']
          : syncedQuotes > 0
            ? ['customers', 'quotations']
            : ['customers']
      );
      void refreshAfterMutationIfNoWs();
      const detailsTh: string[] = [];
      const detailsEn: string[] = [];
      if (res.ownerChanged && (movedQuotes > 0 || movedBackorders > 0)) {
        detailsTh.push(`ย้ายใบเสนอราคา ${movedQuotes} ฉบับ, ค้างส่ง ${movedBackorders} รายการ`);
        detailsEn.push(`${movedQuotes} quotations, ${movedBackorders} backorders moved`);
      }
      if (syncedQuotes > 0) {
        detailsTh.push(`อัปเดตข้อมูลลูกค้าในใบเสนอราคา ${syncedQuotes} ใบ`);
        detailsEn.push(`updated customer info in ${syncedQuotes} quotations`);
      }
      showAlert(
        t('บันทึกสำเร็จ', 'Saved'),
        detailsTh.length > 0
          ? t(
              `บันทึกข้อมูลลูกค้าเรียบร้อยแล้ว (${detailsTh.join(' • ')})`,
              `Customer saved (${detailsEn.join(', ')})`
            )
          : t('บันทึกข้อมูลลูกค้าเรียบร้อยแล้ว', 'Customer saved successfully'),
        'success'
      );
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถบันทึกข้อมูลลูกค้าได้', 'Failed to save customer'),
        'error'
      );
    }
  };

  const handleBulkAssignCustomerOwners = async (
    customerIds: string[],
    ownerUsername: string
  ) => {
    if (!user || !canAssignCustomerOwners(user.role)) return;
    if (!customerIds.length || !ownerUsername.trim()) return;
    try {
      const res = await bulkAssignCustomerOwnersRequest(
        customerIds,
        ownerUsername.trim(),
        user.username
      );
      if (Array.isArray(res.customers)) {
        setCustomers(res.customers);
      }
      if (Array.isArray(res.quotations)) {
        setQuotations((prev) =>
          mergeQuotationsPreservingOmittedInternalNote(prev, res.quotations!)
        );
      }
      if (Array.isArray(res.backorders) && canViewBackorderRecords(user.role)) {
        setBackorders((prev) =>
          mergeBackordersPreservingOmittedImages(prev, res.backorders!)
        );
      }
      applyMutationMeta(res);
      void autoPushToSheets(['customers', 'quotations', 'backorders']);
      void refreshAfterMutationIfNoWs();
      showAlert(
        t('กำหนดผู้รับผิดชอบสำเร็จ', 'Owners Assigned'),
        t(
          `ย้ายลูกค้า ${res.assignedCount} ราย ให้ ${res.ownerUsername} (อัปเดตใบเสนอราคา ${res.updatedQuotationsCount} ฉบับ, ค้างส่ง ${res.updatedBackordersCount} รายการ)`,
          `Assigned ${res.assignedCount} customers to ${res.ownerUsername} (${res.updatedQuotationsCount} quotations, ${res.updatedBackordersCount} backorders updated).`
        ),
        'success'
      );
    } catch (err) {
      showAlert(
        t('กำหนดผู้รับผิดชอบไม่สำเร็จ', 'Assign Failed'),
        err instanceof Error
          ? err.message
          : t('ไม่สามารถย้ายผู้รับผิดชอบลูกค้าได้', 'Failed to assign customer owners'),
        'error'
      );
    }
  };

  const handleDeleteCustomer = (customer: Customer) => {
    if (!user) return;
    showConfirm(
      t('ลบข้อมูลลูกค้า', 'Delete Customer'),
      t(`ต้องการลบลูกค้า "${customer.name}" (${customer.code}) ใช่หรือไม่?`, `Delete customer "${customer.name}" (${customer.code})?`),
      async () => {
        if (shouldUseOptimisticBackgroundSave()) {
          const prevCustomersSnapshot = customersRef.current;
          setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
          knownHashesRef.current = { ...knownHashesRef.current, customers: undefined };
          emitInstantAlert({
            category: 'customer',
            actionType: 'delete',
            targetId: customer.id,
            title: 'ลบข้อมูลลูกค้า',
            message: [customer.code, customer.name].filter(Boolean).join(' - '),
          });
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบข้อมูลลูกค้าเรียบร้อยแล้ว', 'Customer deleted successfully'), 'success');

          void clientMutationQueue.enqueue({
            label: `delete-customer:${customer.id}`,
            execute: () => deleteCustomerRequest(customer.id, user.username),
            onSuccess: (res) => {
              if (Array.isArray(res.customers)) {
                setCustomers(res.customers);
              }
              applyMutationMeta(res);
              void autoPushToSheets(['customers']);
            },
            onError: (err) => {
              setCustomers(prevCustomersSnapshot);
              knownHashesRef.current = { ...knownHashesRef.current, customers: undefined };
              showAlert(
                t('ลบลูกค้าไม่สำเร็จ', 'Delete Failed'),
                err instanceof Error ? err.message : t('ไม่สามารถลบลูกค้าได้ ระบบได้คืนค่ารายการแล้ว', 'Failed to delete customer; restored.'),
                'error'
              );
            },
          });

          pushUndoToast({
            message: t(`ลบลูกค้า "${customer.name}" แล้ว`, `Deleted customer "${customer.name}"`),
            messageTh: `ลบลูกค้า "${customer.name}" แล้ว`,
            messageEn: `Deleted customer "${customer.name}"`,
            durationMs: 7000,
            onUndo: async () => {
              const beforeRestore = customersRef.current;
              setCustomers((prev) => [...prev.filter((c) => c.id !== customer.id), customer]);
              void clientMutationQueue.enqueue({
                label: `restore-customer:${customer.code}`,
                execute: () =>
                  upsertCustomerRequest(
                    {
                      id: customer.id,
                      code: customer.code,
                      name: customer.name,
                      branch: customer.branch || '',
                      address: customer.address,
                      taxId: customer.taxId,
                      phone: customer.phone,
                      shipping: customer.shipping,
                      paymentTerm: customer.paymentTerm,
                    },
                    user.username
                  ),
                onSuccess: (restored) => {
                  if (Array.isArray(restored.customers)) {
                    setCustomers(restored.customers);
                  } else if (restored.customer) {
                    setCustomers((prev) =>
                      prev.map((c) => (c.id === customer.id ? restored.customer : c))
                    );
                  }
                  applyMutationMeta(restored);
                  void autoPushToSheets(['customers']);
                },
                onError: () => {
                  setCustomers(beforeRestore);
                },
              });
            },
          });
          return;
        }

        try {
          const res = await deleteCustomerRequest(customer.id, user.username);
          if (Array.isArray(res.customers)) {
            setCustomers(res.customers);
          } else {
            setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
          }
          applyMutationMeta(res);
          emitInstantAlert({
            category: 'customer',
            actionType: 'delete',
            targetId: customer.id,
            title: 'ลบข้อมูลลูกค้า',
            message: [customer.code, customer.name].filter(Boolean).join(' - '),
          });
          void autoPushToSheets(['customers']);
          void refreshAfterMutationIfNoWs();
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบข้อมูลลูกค้าเรียบร้อยแล้ว', 'Customer deleted successfully'), 'success');
          pushUndoToast({
            message: t(`ลบลูกค้า "${customer.name}" แล้ว`, `Deleted customer "${customer.name}"`),
            messageTh: `ลบลูกค้า "${customer.name}" แล้ว`,
            messageEn: `Deleted customer "${customer.name}"`,
            durationMs: 7000,
            onUndo: async () => {
              const restored = await upsertCustomerRequest(
                {
                  id: customer.id,
                  code: customer.code,
                  name: customer.name,
                  branch: customer.branch || '',
                  address: customer.address,
                  taxId: customer.taxId,
                  phone: customer.phone,
                  shipping: customer.shipping,
                  paymentTerm: customer.paymentTerm,
                },
                user.username
              );
              if (Array.isArray(restored.customers)) {
                setCustomers(restored.customers);
              } else if (restored.customer) {
                setCustomers((prev) => [...prev, restored.customer]);
              }
              applyMutationMeta(restored);
              void autoPushToSheets(['customers']);
              void refreshAfterMutationIfNoWs();
            },
          });
        } catch (err) {
          showAlert(
            t('ข้อผิดพลาด', 'Error'),
            err instanceof Error ? err.message : t('ไม่สามารถลบลูกค้าได้', 'Failed to delete customer'),
            'error'
          );
        }
      }
    );
  };

  const handleStartQuoteForCustomer = (customer: Customer) => {
    setIsEditingQuotation(false);
    const nextNum = getNextQuoteNumber(quotations.map((q) => q.quoteNumber));
    const blank = createBlankDraft(
      nextNum,
      lang,
      resolveSalesContactForUser(user),
      resolveSalesPhoneForUser(user)
    );
    setDraft({
      ...blank,
      customerId: customer.code,
      customerName: customer.name,
      customerBranch: customer.branch || '',
      customerAddress: customer.address,
      customerTaxId: customer.taxId,
      customerContact: customer.phone,
      customerShipping: customer.shipping,
      paymentTerm: normalizePaymentTermValue(customer.paymentTerm),
    });
    navigateToPage('quotation');
  };

  const handleSaveBackorder = async () => {
    if (!user || !canAccessBackorders(user.role)) return;
    const grandTotal = computeBackorderGrandTotal(backorderDraft.items);

    if (shouldUseOptimisticBackgroundSave()) {
      const customerName = String(backorderDraft.customerName || '').trim();
      if (!customerName) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุชื่อลูกค้า', 'Customer name is required'), 'error');
        return;
      }
      if (!Array.isArray(backorderDraft.items) || backorderDraft.items.length === 0) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ', 'Please add at least 1 product item'), 'error');
        return;
      }

      const prevBackordersSnapshot = backordersRef.current;
      const sanitizedImages = sanitizeBackorderImages(backorderDraft.images);
      const prevDraftSnapshot: BackorderDraft = {
        ...backorderDraft,
        images: sanitizedImages,
        items: [...backorderDraft.items],
      };
      const wasEditing = isEditingBackorder;
      const resolvedId = backorderDraft.id || buildBackorderId();
      const optimisticRecord: BackorderRecord = {
        id: resolvedId,
        date: String(backorderDraft.date || '').trim() || getTodayIsoDate(),
        poNumber: String(backorderDraft.poNumber || '').trim(),
        customerId: String(backorderDraft.customerId || '').trim(),
        customerName,
        customerBranch: String(backorderDraft.customerBranch || '').trim(),
        customerAddress: String(backorderDraft.customerAddress || '').trim(),
        customerShipping: String(backorderDraft.customerShipping || '').trim(),
        note: String(backorderDraft.note || '').trim(),
        images: sanitizedImages,
        grandTotal: Math.round(grandTotal * 100) / 100,
        status: 'ค้างส่ง',
        items: backorderDraft.items.map((item) => ({ ...item })),
        updatedBy: user.username,
        updatedAt: new Date().toISOString(),
      };

      setBackorders((prev) => {
        const exists = prev.some((b) => b.id === resolvedId);
        return exists
          ? prev.map((b) => (b.id === resolvedId ? optimisticRecord : b))
          : [optimisticRecord, ...prev];
      });
      knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
      emitInstantAlert({
        category: 'backorder',
        actionType: wasEditing ? 'update' : 'create',
        targetId: resolvedId,
        title: wasEditing ? 'อัปเดตรายการค้างส่ง' : 'เพิ่มรายการค้างส่งใหม่',
        message: [optimisticRecord.poNumber, optimisticRecord.customerName]
          .filter(Boolean)
          .join(' - '),
      });

      if (wasEditing) {
        showAlert(
          t('บันทึกการแก้ไขสำเร็จ', 'Changes Saved'),
          t(
            `อัปเดตรายการค้างส่ง (${resolvedId}) เรียบร้อยแล้ว`,
            `Updated backorder (${resolvedId}) successfully.`
          ),
          'success'
        );
        setIsEditingBackorder(false);
        setBackorderDraft(createBlankBackorderDraft());
      } else {
        setBackorderDraft(createBlankBackorderDraft());
        showAlert(
          t('บันทึกสำเร็จ', 'Saved'),
          t(
            `บันทึกรายการค้างส่งของ "${optimisticRecord.customerName}" เรียบร้อยแล้ว`,
            `Saved backorder for "${optimisticRecord.customerName}".`
          ),
          'success'
        );
      }

      void clientMutationQueue.enqueue({
        label: `save-backorder:${resolvedId}`,
        execute: () =>
          saveBackorderRequest(
            {
              id: resolvedId,
              date: optimisticRecord.date,
              poNumber: optimisticRecord.poNumber,
              customerId: optimisticRecord.customerId,
              customerName: optimisticRecord.customerName,
              customerBranch: optimisticRecord.customerBranch,
              customerAddress: optimisticRecord.customerAddress,
              customerShipping: optimisticRecord.customerShipping,
              note: optimisticRecord.note,
              images: optimisticRecord.images,
              grandTotal: optimisticRecord.grandTotal,
              items: prevDraftSnapshot.items,
            },
            user.username
          ),
        onSuccess: (res) => {
          if (Array.isArray(res.backorders)) {
            setBackorders((prev) =>
              mergeBackordersPreservingOmittedImages(prev, res.backorders!)
            );
          } else if (res.backorder) {
            setBackorders((prev) =>
              prev.map((b) =>
                b.id === resolvedId || b.id === res.backorder.id ? res.backorder : b
              )
            );
          }
          applyMutationMeta(res);
          void autoPushToSheets(['backorders']);
        },
        onError: (err) => {
          setBackorders(prevBackordersSnapshot);
          setIsEditingBackorder(wasEditing);
          setBackorderDraft(prevDraftSnapshot);
          knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
          showAlert(
            t('ซิงค์รายการค้างส่งไม่สำเร็จ', 'Backorder Sync Failed'),
            err instanceof Error
              ? err.message
              : t('ไม่สามารถบันทึกรายการค้างส่งได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to save backorder; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await saveBackorderRequest(
        {
          id: backorderDraft.id,
          date: backorderDraft.date,
          poNumber: backorderDraft.poNumber,
          customerId: backorderDraft.customerId,
          customerName: backorderDraft.customerName,
          customerBranch: backorderDraft.customerBranch,
          customerAddress: backorderDraft.customerAddress,
          customerShipping: backorderDraft.customerShipping,
          note: backorderDraft.note,
          images: sanitizeBackorderImages(backorderDraft.images),
          grandTotal,
          items: backorderDraft.items,
        },
        user.username
      );
      if (Array.isArray(res.backorders)) {
        setBackorders((prev) =>
          mergeBackordersPreservingOmittedImages(prev, res.backorders!)
        );
      } else if (res.backorder) {
        setBackorders((prev) => {
          const exists = prev.some((b) => b.id === res.backorder.id);
          return exists
            ? prev.map((b) => (b.id === res.backorder.id ? res.backorder : b))
            : [res.backorder, ...prev];
        });
      }
      applyMutationMeta(res);
      emitInstantAlert({
        category: 'backorder',
        actionType: isEditingBackorder ? 'update' : 'create',
        targetId: res.backorder?.id || backorderDraft.id,
        title: isEditingBackorder ? 'อัปเดตรายการค้างส่ง' : 'เพิ่มรายการค้างส่งใหม่',
        message: [res.backorder?.poNumber || backorderDraft.poNumber, res.backorder?.customerName || backorderDraft.customerName]
          .filter(Boolean)
          .join(' - '),
      });
      void autoPushToSheets(['backorders']);
      void refreshAfterMutationIfNoWs();

      if (isEditingBackorder) {
        showAlert(
          t('บันทึกการแก้ไขสำเร็จ', 'Changes Saved'),
          t(
            `อัปเดตรายการค้างส่ง (${res.backorder?.id || backorderDraft.id || ''}) เรียบร้อยแล้ว`,
            `Updated backorder (${res.backorder?.id || backorderDraft.id || ''}) successfully.`
          ),
          'success'
        );
        setIsEditingBackorder(false);
        setBackorderDraft(createBlankBackorderDraft());
      } else {
        setBackorderDraft(createBlankBackorderDraft());
        showAlert(
          t('บันทึกสำเร็จ', 'Saved'),
          t(
            `บันทึกรายการค้างส่งของ "${res.backorder?.customerName || backorderDraft.customerName}" เรียบร้อยแล้ว`,
            `Saved backorder for "${res.backorder?.customerName || backorderDraft.customerName}".`
          ),
          'success'
        );
      }
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error
          ? err.message
          : t('ไม่สามารถบันทึกรายการค้างส่งได้', 'Failed to save backorder'),
        'error'
      );
    }
  };

  const handleDeleteBackorder = (record: BackorderRecord) => {
    if (!user || !canAccessBackorders(user.role)) return;
    showConfirm(
      t('ลบรายการค้างส่ง', 'Delete Backorder'),
      t(
        `ต้องการลบรายการค้างส่งของ "${record.customerName}" (${record.id}) ใช่หรือไม่?` +
          ((record.images?.length || 0) > 0
            ? `\nรูปภาพแนบจำนวน ${record.images!.length} รูปจะถูกลบออกจาก Google Drive อัตโนมัติด้วย`
            : ''),
        `Delete backorder "${record.customerName}" (${record.id})?` +
          ((record.images?.length || 0) > 0
            ? `\n${record.images!.length} attached image(s) will also be removed from Google Drive automatically.`
            : '')
      ),
      async () => {
        if (shouldUseOptimisticBackgroundSave()) {
          const prevBackordersSnapshot = backordersRef.current;
          setBackorders((prev) => prev.filter((b) => b.id !== record.id));
          knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
          emitInstantAlert({
            category: 'backorder',
            actionType: 'delete',
            targetId: record.id,
            title: 'ลบรายการค้างส่ง',
            message: [record.poNumber, record.customerName].filter(Boolean).join(' - '),
          });
          if (isEditingBackorder && backorderDraft.id === record.id) {
            setIsEditingBackorder(false);
            setBackorderDraft(createBlankBackorderDraft());
          }
          showAlert(
            t('ลบสำเร็จ', 'Deleted'),
            t('ลบรายการค้างส่งเรียบร้อยแล้ว', 'Backorder deleted successfully'),
            'success'
          );

          void clientMutationQueue.enqueue({
            label: `delete-backorder:${record.id}`,
            execute: () => deleteBackorderRequest(record.id, user.username),
            onSuccess: (res) => {
              if (Array.isArray(res.backorders)) {
                setBackorders(res.backorders);
              }
              applyMutationMeta(res);
              void autoPushToSheets(['backorders']);
            },
            onError: (err) => {
              setBackorders(prevBackordersSnapshot);
              knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
              showAlert(
                t('ลบรายการค้างส่งไม่สำเร็จ', 'Delete Failed'),
                err instanceof Error
                  ? err.message
                  : t('ไม่สามารถลบรายการค้างส่งได้ ระบบได้คืนค่ารายการแล้ว', 'Failed to delete backorder; restored.'),
                'error'
              );
            },
          });

          pushUndoToast({
            message: t(`ลบรายการค้างส่ง "${record.customerName}" แล้ว`, `Deleted backorder "${record.customerName}"`),
            messageTh: `ลบรายการค้างส่ง "${record.customerName}" แล้ว`,
            messageEn: `Deleted backorder "${record.customerName}"`,
            durationMs: 7000,
            onUndo: async () => {
              const beforeRestore = backordersRef.current;
              setBackorders((prev) => [record, ...prev.filter((b) => b.id !== record.id)]);
              void clientMutationQueue.enqueue({
                label: `restore-backorder:${record.id}`,
                execute: () => saveBackorderRequest(record, user.username),
                onSuccess: (restored) => {
                  if (Array.isArray(restored.backorders)) {
                    setBackorders(restored.backorders);
                  } else if (restored.backorder) {
                    setBackorders((prev) => [
                      restored.backorder,
                      ...prev.filter((b) => b.id !== record.id && b.id !== restored.backorder.id),
                    ]);
                  }
                  applyMutationMeta(restored);
                  void autoPushToSheets(['backorders']);
                },
                onError: () => {
                  setBackorders(beforeRestore);
                },
              });
            },
          });
          return;
        }

        try {
          const res = await deleteBackorderRequest(record.id, user.username);
          if (Array.isArray(res.backorders)) {
            setBackorders(res.backorders);
          } else {
            setBackorders((prev) => prev.filter((b) => b.id !== record.id));
          }
          applyMutationMeta(res);
          emitInstantAlert({
            category: 'backorder',
            actionType: 'delete',
            targetId: record.id,
            title: 'ลบรายการค้างส่ง',
            message: [record.poNumber, record.customerName].filter(Boolean).join(' - '),
          });
          void autoPushToSheets(['backorders']);
          void refreshAfterMutationIfNoWs();
          if (isEditingBackorder && backorderDraft.id === record.id) {
            setIsEditingBackorder(false);
            setBackorderDraft(createBlankBackorderDraft());
          }
          showAlert(
            t('ลบสำเร็จ', 'Deleted'),
            t('ลบรายการค้างส่งเรียบร้อยแล้ว', 'Backorder deleted successfully'),
            'success'
          );
          pushUndoToast({
            message: t(`ลบรายการค้างส่ง "${record.customerName}" แล้ว`, `Deleted backorder "${record.customerName}"`),
            messageTh: `ลบรายการค้างส่ง "${record.customerName}" แล้ว`,
            messageEn: `Deleted backorder "${record.customerName}"`,
            durationMs: 7000,
            onUndo: async () => {
              const restored = await saveBackorderRequest(record, user.username);
              if (Array.isArray(restored.backorders)) {
                setBackorders(restored.backorders);
              } else if (restored.backorder) {
                setBackorders((prev) => [restored.backorder, ...prev.filter((b) => b.id !== restored.backorder.id)]);
              }
              applyMutationMeta(restored);
              void autoPushToSheets(['backorders']);
              void refreshAfterMutationIfNoWs();
            },
          });
        } catch (err) {
          showAlert(
            t('ข้อผิดพลาด', 'Error'),
            err instanceof Error
              ? err.message
              : t('ไม่สามารถลบรายการค้างส่งได้', 'Failed to delete backorder'),
            'error'
          );
        }
      }
    );
  };

  const handleEditBackorderFromRecords = (record: BackorderRecord) => {
    if (!user || !canAccessBackorders(user.role)) return;
    setIsEditingBackorder(true);
    setBackorderDraft({
      id: record.id,
      date: toIsoDateInputValue(record.date) || record.date || getTodayIsoDate(),
      poNumber: record.poNumber || '',
      customerId: record.customerId || '',
      customerName: record.customerName || '',
      customerBranch: record.customerBranch || '',
      customerAddress: record.customerAddress || '',
      customerShipping: record.customerShipping || '',
      note: record.note || '',
      images: sanitizeBackorderImages(record.images),
      items: JSON.parse(JSON.stringify(record.items || [])),
    });
    navigateToPage('backorders');
  };

  const handleUpdateBackorderImages = async (
    record: BackorderRecord,
    nextImages: string[]
  ) => {
    if (!user || !canAccessBackorders(user.role)) return;
    const sanitized = sanitizeBackorderImages(nextImages);
    const updatedRecord: BackorderRecord = {
      ...record,
      images: sanitized,
      updatedBy: user.username,
      updatedAt: new Date().toISOString(),
    };
    const prevSnapshot = backordersRef.current;

    setBackorders((prev) =>
      prev.map((b) => (b.id === record.id ? updatedRecord : b))
    );
    knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };

    if (shouldUseOptimisticBackgroundSave()) {
      void clientMutationQueue.enqueue({
        label: `update-backorder-images:${record.id}`,
        execute: () => saveBackorderRequest(updatedRecord, user.username),
        onSuccess: (res) => {
          if (Array.isArray(res.backorders)) {
            setBackorders((prev) =>
              mergeBackordersPreservingOmittedImages(prev, res.backorders!)
            );
          } else if (res.backorder) {
            setBackorders((prev) =>
              prev.map((b) => (b.id === record.id ? res.backorder : b))
            );
          }
          applyMutationMeta(res);
          void autoPushToSheets(['backorders']);
        },
        onError: (err) => {
          setBackorders(prevSnapshot);
          knownHashesRef.current = { ...knownHashesRef.current, backorders: undefined };
          showAlert(
            t('อัปเดตรูปภาพไม่สำเร็จ', 'Image Update Failed'),
            err instanceof Error
              ? err.message
              : t(
                  'ไม่สามารถบันทึกรูปภาพรายการค้างส่งได้ ระบบได้คืนค่าเดิมแล้ว',
                  'Failed to save backorder images; reverted.'
                ),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await saveBackorderRequest(updatedRecord, user.username);
      if (Array.isArray(res.backorders)) {
        setBackorders((prev) =>
          mergeBackordersPreservingOmittedImages(prev, res.backorders!)
        );
      } else if (res.backorder) {
        setBackorders((prev) =>
          prev.map((b) => (b.id === record.id ? res.backorder : b))
        );
      }
      applyMutationMeta(res);
      void autoPushToSheets(['backorders']);
    } catch (err) {
      setBackorders(prevSnapshot);
      showAlert(
        t('อัปเดตรูปภาพไม่สำเร็จ', 'Image Update Failed'),
        err instanceof Error
          ? err.message
          : t('ไม่สามารถบันทึกรูปภาพได้', 'Failed to save images.'),
        'error'
      );
    }
  };

  const handleStartBackorderForCustomer = (customerInfo: {
    customerId: string;
    customerName: string;
    customerBranch?: string;
    customerAddress: string;
    customerShipping: string;
  }) => {
    if (!user || !canAccessBackorders(user.role)) return;
    setIsEditingBackorder(false);
    setBackorderDraft(createBlankBackorderDraft(customerInfo));
    navigateToPage('backorders');
  };

  const handleClearBackorder = () => {
    const prevSnapshot: BackorderDraft = {
      ...backorderDraft,
      images: [...(backorderDraft.images || [])],
      items: [...backorderDraft.items],
    };
    const hasContent =
      prevSnapshot.items.length > 0 ||
      (prevSnapshot.images?.length || 0) > 0 ||
      Boolean(prevSnapshot.customerName.trim()) ||
      Boolean(prevSnapshot.poNumber.trim()) ||
      Boolean(prevSnapshot.note.trim());

    if (!hasContent) return;

    if (isEditingBackorder) {
      setBackorderDraft((prev) => ({ ...prev, items: [] }));
    } else {
      setBackorderDraft(createBlankBackorderDraft());
    }

    pushUndoToast({
      message: t('ล้างรายการค้างส่งแล้ว', 'Cleared backorder draft'),
      messageTh: 'ล้างรายการค้างส่งแล้ว',
      messageEn: 'Cleared backorder draft',
      durationMs: 6500,
      onUndo: () => {
        setBackorderDraft(prevSnapshot);
      },
    });
  };

  const handleExitBackorderEditMode = () => {
    showConfirm(
      t('ยกเลิกการแก้ไข', 'Exit Edit Mode'),
      t(
        'ต้องการออกจากโหมดแก้ไขและเริ่มสร้างรายการค้างส่งใหม่ใช่หรือไม่?',
        'Exit editing mode and start a new backorder draft?'
      ),
      () => {
        setIsEditingBackorder(false);
        setBackorderDraft(createBlankBackorderDraft());
      }
    );
  };

  // Register app-level overlays with the LIFO mobile/tablet back-button stack
  useBackHandler(notifDrawerOpen, () => setNotifDrawerOpen(false));
  useBackHandler(sheetsModalOpen, () => setSheetsModalOpen(false));
  useBackHandler(dialog.open, () => setDialog((d) => ({ ...d, open: false })));

  const navigateToPage = useCallback(
    (
      nextPage: PageId | ((prev: PageId) => PageId),
      options?: { categoryFilter?: string }
    ) => {
      const currentPage = activePageRef.current;
      const resolvedPage = typeof nextPage === 'function' ? nextPage(currentPage) : nextPage;
      const role = userRef.current?.role;
      if (resolvedPage === 'backorders' && !canAccessBackorders(role)) {
        return;
      }
      if (resolvedPage === 'backorder-records' && !canViewBackorderRecords(role)) {
        return;
      }
      if (resolvedPage === 'users' && role !== 'Super Admin') {
        return;
      }
      if (resolvedPage === 'audit-log' && !canViewAuditLogs(role)) {
        return;
      }
      const nextCatFilter = resolveProductCategoryFilterOnNavigation({
        nextPage: resolvedPage,
        explicitCategoryFilter: options?.categoryFilter,
      });
      setProductCategoryFilter(nextCatFilter);
      if (resolvedPage === 'products' && !options?.categoryFilter) {
        setProductsNavVersion((v) => v + 1);
      }
      if (resolvedPage !== currentPage) {
        const nextStack = pushPageToStack(pageStackRef.current, resolvedPage);
        pageStackRef.current = nextStack;
        const depth = resolvedPage === 'home' ? 1 : Math.max(2, nextStack.length);
        try {
          window.history.pushState(
            buildAppHistoryState('page', resolvedPage, depth),
            '',
            buildSafeHashUrl(resolvedPage)
          );
        } catch {
          // ignore history restrictions in sandboxed environments
        }
        activePageRef.current = resolvedPage;
        setActivePage(resolvedPage);
      }
    },
    []
  );

  // Initialize root history guard on mount so mobile/tablet back button & swipe-to-back
  // walk step-by-step back through every visited page/view/edit mode until Home,
  // and trap history on Home so users don't accidentally exit the web app / PWA.
  useEffect(() => {
    try {
      const currentState = window.history.state;
      if (!isAppHistoryState(currentState) || currentState.kind === 'guard') {
        window.history.replaceState(
          buildAppHistoryState('guard', 'home', 0),
          '',
          buildSafeHashUrl('home')
        );
        window.history.pushState(
          buildAppHistoryState('page', 'home', 1),
          '',
          buildSafeHashUrl('home')
        );
        pageStackRef.current = createPageStack('home');
      } else if (currentState.page !== activePageRef.current) {
        window.history.replaceState(
          buildAppHistoryState('page', activePageRef.current, 1),
          '',
          buildSafeHashUrl(activePageRef.current)
        );
        pageStackRef.current = createPageStack(activePageRef.current);
      }
    } catch {
      // ignore history restrictions in sandboxed environments
    }

    const handlePopState = (event: PopStateEvent) => {
      const parsedState = isAppHistoryState(event.state) ? event.state : null;
      const currentPage = activePageRef.current;

      const decision = resolvePopNavigation({
        currentPage,
        pageStack: pageStackRef.current,
        statePage: parsedState ? parsedState.page : null,
        stateKind: parsedState ? parsedState.kind : null,
        hasOpenOverlay: hasBackOverlays(),
      });

      if (decision.action === 'close-overlay') {
        popTopBackOverlay();
      } else if (decision.action === 'navigate') {
        // When stepping back out of quotation/backorder edit mode, reset edit state cleanly
        if (currentPage === 'quotation' && isEditingQuotationRef.current) {
          setIsEditingQuotation(false);
          setDraft(
            createBlankDraft(
              getNextQuoteNumber(quotationsRef.current.map((q) => q.quoteNumber)),
              langRef.current,
              resolveSalesContactForUser(userRef.current),
              resolveSalesPhoneForUser(userRef.current)
            )
          );
        }
        if (currentPage === 'backorders' && isEditingBackorderRef.current) {
          setIsEditingBackorder(false);
          setBackorderDraft(createBlankBackorderDraft());
        }
        setProductCategoryFilter(
          resolveProductCategoryFilterOnNavigation({ nextPage: decision.nextPage })
        );
        if (decision.nextPage === 'products') {
          setProductsNavVersion((v) => v + 1);
        }
        activePageRef.current = decision.nextPage;
        setActivePage(decision.nextPage);
      }

      pageStackRef.current = decision.nextStack;

      if (decision.repushState) {
        try {
          window.history.pushState(
            buildAppHistoryState('page', decision.nextPage, decision.repushDepth),
            '',
            buildSafeHashUrl(decision.nextPage)
          );
        } catch {
          // ignore history restrictions in sandboxed environments
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const handleSaveUser = async (data: Partial<UserAccount>) => {
    if (!user) return;
    if (shouldUseOptimisticBackgroundSave()) {
      const username = String(data.username || '').trim();
      if (!username) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณาระบุชื่อผู้ใช้งาน', 'Username is required'), 'error');
        return;
      }
      const prevUsersSnapshot = usersRef.current;
      const existing = data.id ? prevUsersSnapshot.find((u) => u.id === data.id) : undefined;
      if (
        prevUsersSnapshot.some(
          (u) =>
            u.username.trim().toLowerCase() === username.toLowerCase() &&
            (!data.id || u.id !== data.id)
        )
      ) {
        showAlert(
          t('ข้อผิดพลาด', 'Error'),
          t(`Username "${username}" มีอยู่ในระบบแล้ว`, `Username "${username}" already exists`),
          'error'
        );
        return;
      }
      const password = String(data.password || '').trim();
      if (!existing && !password) {
        showAlert(t('ข้อผิดพลาด', 'Error'), t('กรุณากำหนดรหัสผ่านสำหรับผู้ใช้ใหม่', 'Password is required for new users'), 'error');
        return;
      }
      if (password && password.length < 8) {
        showAlert(
          t('ข้อผิดพลาด', 'Error'),
          t('รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร', 'Password must be at least 8 characters'),
          'error'
        );
        return;
      }
      const nextRole = normalizeRoleName(data.role !== undefined ? data.role : existing?.role || 'Sale');
      const nextStatus: UserStatus =
        String(data.status !== undefined ? data.status : existing?.status || 'Active').toLowerCase() === 'inactive'
          ? 'Inactive'
          : 'Active';
      if (
        existing &&
        existing.role === 'Super Admin' &&
        existing.status === 'Active' &&
        (nextRole !== 'Super Admin' || nextStatus !== 'Active') &&
        !prevUsersSnapshot.some((u) => u.id !== existing.id && u.role === 'Super Admin' && u.status === 'Active')
      ) {
        showAlert(
          t('ข้อผิดพลาด', 'Error'),
          t('ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี', 'At least one active Super Admin account is required'),
          'error'
        );
        return;
      }

      const optimisticId = existing?.id || `user-opt-${Date.now()}`;
      const optimisticUser: UserAccount = {
        id: optimisticId,
        username,
        role: nextRole,
        name: String(data.name || username).trim() || username,
        phone: String(data.phone !== undefined ? data.phone : existing?.phone || '').trim(),
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      setUsers((prev) =>
        existing
          ? prev.map((u) => (u.id === existing.id ? optimisticUser : u))
          : [...prev, optimisticUser]
      );
      knownHashesRef.current = { ...knownHashesRef.current, users: undefined };
      emitInstantAlert({
        category: 'user',
        actionType: data.id ? 'update' : 'create',
        targetId: data.username,
        title: data.id ? 'อัปเดตผู้ใช้งาน' : 'เพิ่มผู้ใช้งานใหม่',
        message: [data.name, data.username].filter(Boolean).join(' - '),
      });
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว', 'User account saved successfully'), 'success');

      void clientMutationQueue.enqueue({
        label: `save-user:${username}`,
        execute: () => saveUserRequest(data, user.username),
        onSuccess: (res) => {
          setUsers(res.users);
          applyMutationMeta(res);
          void autoPushToSheets(['users']);
        },
        onError: (err) => {
          setUsers(prevUsersSnapshot);
          knownHashesRef.current = { ...knownHashesRef.current, users: undefined };
          showAlert(
            t('ซิงค์ผู้ใช้งานไม่สำเร็จ', 'User Sync Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถบันทึกผู้ใช้งานได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to save user; reverted.'),
            'error'
          );
        },
      });
      return;
    }

    try {
      const res = await saveUserRequest(data, user.username);
      setUsers(res.users);
      applyMutationMeta(res);
      emitInstantAlert({
        category: 'user',
        actionType: data.id ? 'update' : 'create',
        targetId: data.username,
        title: data.id ? 'อัปเดตผู้ใช้งาน' : 'เพิ่มผู้ใช้งานใหม่',
        message: [data.name, data.username].filter(Boolean).join(' - '),
      });
      void autoPushToSheets(['users']);
      showAlert(t('บันทึกสำเร็จ', 'Saved'), t('บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว', 'User account saved successfully'), 'success');
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถบันทึกผู้ใช้งานได้', 'Failed to save user'),
        'error'
      );
    }
  };

  const handleToggleUserStatus = async (targetUser: UserAccount) => {
    if (!user) return;
    const prevStatus: UserStatus = targetUser.status;
    const nextStatus: UserStatus = prevStatus === 'Active' ? 'Inactive' : 'Active';

    if (shouldUseOptimisticBackgroundSave()) {
      const prevUsersSnapshot = usersRef.current;
      if (
        targetUser.role === 'Super Admin' &&
        prevStatus === 'Active' &&
        nextStatus !== 'Active' &&
        !prevUsersSnapshot.some((u) => u.id !== targetUser.id && u.role === 'Super Admin' && u.status === 'Active')
      ) {
        showAlert(
          t('ข้อผิดพลาด', 'Error'),
          t('ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี', 'At least one active Super Admin account is required'),
          'error'
        );
        return;
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, status: nextStatus } : u))
      );
      knownHashesRef.current = { ...knownHashesRef.current, users: undefined };

      void clientMutationQueue.enqueue({
        label: `toggle-user:${targetUser.username}`,
        execute: () =>
          saveUserRequest(
            {
              id: targetUser.id,
              username: targetUser.username,
              role: targetUser.role,
              name: targetUser.name,
              status: nextStatus,
            },
            user.username
          ),
        onSuccess: (res) => {
          setUsers(res.users);
          applyMutationMeta(res);
          void autoPushToSheets(['users']);
        },
        onError: (err) => {
          setUsers(prevUsersSnapshot);
          knownHashesRef.current = { ...knownHashesRef.current, users: undefined };
          showAlert(
            t('เปลี่ยนสถานะไม่สำเร็จ', 'Status Change Failed'),
            err instanceof Error ? err.message : t('ไม่สามารถเปลี่ยนสถานะผู้ใช้ได้ ระบบได้คืนค่าเดิมแล้ว', 'Failed to toggle user status; reverted.'),
            'error'
          );
        },
      });

      pushUndoToast({
        message: t(
          `เปลี่ยนสถานะ ${targetUser.username} เป็น ${nextStatus} แล้ว`,
          `Set ${targetUser.username} to ${nextStatus}`
        ),
        messageTh: `เปลี่ยนสถานะ ${targetUser.username} เป็น ${nextStatus} แล้ว`,
        messageEn: `Set ${targetUser.username} to ${nextStatus}`,
        durationMs: 6000,
        onUndo: async () => {
          const beforeRevert = usersRef.current;
          setUsers((prev) =>
            prev.map((u) => (u.id === targetUser.id ? { ...u, status: prevStatus } : u))
          );
          void clientMutationQueue.enqueue({
            label: `revert-user:${targetUser.username}`,
            execute: () =>
              saveUserRequest(
                {
                  id: targetUser.id,
                  username: targetUser.username,
                  role: targetUser.role,
                  name: targetUser.name,
                  status: prevStatus,
                },
                user.username
              ),
            onSuccess: (revertRes) => {
              setUsers(revertRes.users);
              applyMutationMeta(revertRes);
              void autoPushToSheets(['users']);
            },
            onError: () => {
              setUsers(beforeRevert);
            },
          });
        },
      });
      return;
    }

    try {
      const res = await saveUserRequest(
        {
          id: targetUser.id,
          username: targetUser.username,
          role: targetUser.role,
          name: targetUser.name,
          status: nextStatus,
        },
        user.username
      );
      setUsers(res.users);
      applyMutationMeta(res);
      void autoPushToSheets(['users']);
      pushUndoToast({
        message: t(
          `เปลี่ยนสถานะ ${targetUser.username} เป็น ${nextStatus} แล้ว`,
          `Set ${targetUser.username} to ${nextStatus}`
        ),
        messageTh: `เปลี่ยนสถานะ ${targetUser.username} เป็น ${nextStatus} แล้ว`,
        messageEn: `Set ${targetUser.username} to ${nextStatus}`,
        durationMs: 6000,
        onUndo: async () => {
          const revertRes = await saveUserRequest(
            {
              id: targetUser.id,
              username: targetUser.username,
              role: targetUser.role,
              name: targetUser.name,
              status: prevStatus,
            },
            user.username
          );
          setUsers(revertRes.users);
          applyMutationMeta(revertRes);
          void autoPushToSheets(['users']);
        },
      });
    } catch (err) {
      showAlert(
        t('ข้อผิดพลาด', 'Error'),
        err instanceof Error ? err.message : t('ไม่สามารถเปลี่ยนสถานะผู้ใช้ได้', 'Failed to toggle user status'),
        'error'
      );
    }
  };

  const handleDeleteUser = (targetUser: UserAccount) => {
    if (!user) return;
    showConfirm(
      t('ลบบัญชีผู้ใช้งาน', 'Delete User Account'),
      t(`ต้องการลบบัญชี "${targetUser.username}" ใช่หรือไม่?`, `Delete account "${targetUser.username}"?`),
      async () => {
        if (shouldUseOptimisticBackgroundSave()) {
          const prevUsersSnapshot = usersRef.current;
          if (targetUser.username.toLowerCase() === user.username.toLowerCase()) {
            showAlert(t('ข้อผิดพลาด', 'Error'), t('ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้', 'Cannot delete your active account'), 'error');
            return;
          }
          const remaining = prevUsersSnapshot.filter((u) => u.id !== targetUser.id);
          if (!remaining.some((u) => u.role === 'Super Admin' && u.status === 'Active')) {
            showAlert(
              t('ข้อผิดพลาด', 'Error'),
              t('ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี', 'At least one active Super Admin account is required'),
              'error'
            );
            return;
          }
          setUsers(remaining);
          knownHashesRef.current = { ...knownHashesRef.current, users: undefined };
          emitInstantAlert({
            category: 'user',
            actionType: 'delete',
            targetId: targetUser.username,
            title: 'ลบผู้ใช้งาน',
            message: [targetUser.name, targetUser.username].filter(Boolean).join(' - '),
          });
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบบัญชีผู้ใช้งานเรียบร้อยแล้ว', 'User account deleted'), 'success');

          pushUndoToast({
            message: t(`ลบผู้ใช้ "${targetUser.username}" แล้ว`, `Deleted user "${targetUser.username}"`),
            messageTh: `ลบผู้ใช้ "${targetUser.username}" แล้ว`,
            messageEn: `Deleted user "${targetUser.username}"`,
            durationMs: 7000,
            onUndo: () => {
              setUsers((prev) => [...prev, targetUser]);
              void clientMutationQueue.enqueue({
                label: `save-user:${targetUser.id}`,
                execute: () => saveUserRequest(targetUser, user.username),
                onSuccess: (res) => {
                  applyMutationMeta(res);
                  void autoPushToSheets(['users']);
                },
                onError: () => {},
              });
            },
          });

          void clientMutationQueue.enqueue({
            label: `delete-user:${targetUser.id}`,
            execute: () => deleteUserRequest(targetUser.id, user.username),
            onSuccess: (res) => {
              setUsers(res.users);
              applyMutationMeta(res);
              void autoPushToSheets(['users']);
            },
            onError: (err) => {
              setUsers(prevUsersSnapshot);
              knownHashesRef.current = { ...knownHashesRef.current, users: undefined };
              showAlert(
                t('ลบบัญชีไม่สำเร็จ', 'Delete User Failed'),
                err instanceof Error ? err.message : t('ไม่สามารถลบบัญชีผู้ใช้งานได้ ระบบได้คืนค่ารายการแล้ว', 'Failed to delete user; restored.'),
                'error'
              );
            },
          });
          return;
        }

        try {
          const res = await deleteUserRequest(targetUser.id, user.username);
          setUsers(res.users);
          applyMutationMeta(res);
          emitInstantAlert({
            category: 'user',
            actionType: 'delete',
            targetId: targetUser.username,
            title: 'ลบผู้ใช้งาน',
            message: [targetUser.name, targetUser.username].filter(Boolean).join(' - '),
          });
          void autoPushToSheets(['users']);
          showAlert(t('ลบสำเร็จ', 'Deleted'), t('ลบบัญชีผู้ใช้งานเรียบร้อยแล้ว', 'User account deleted'), 'success');
        } catch (err) {
          showAlert(
            t('ข้อผิดพลาด', 'Error'),
            err instanceof Error ? err.message : t('ไม่สามารถลบบัญชีผู้ใช้งานได้', 'Failed to delete user'),
            'error'
          );
        }
      }
    );
  };

  const unreadNotifications = useMemo(() => {
    if (!user) return 0;
    return computeUnreadCount(notifications, user.username);
  }, [notifications, user]);

  useEffect(() => {
    const count = user ? unreadNotifications : 0;
    const applyBadge = () => {
      if (typeof document !== 'undefined') {
        document.title = formatDocumentTitleWithBadge(baseDocumentTitleRef.current, count);
      }
      if (initialDataLoaded || !user) {
        void syncAppBadgeSafe(count);
        void syncServiceWorkerBadge(count);
      }
    };
    applyBadge();
    if (user?.username && initialDataLoaded) {
      const timer = window.setTimeout(() => {
        void syncPushBadgeState(user.username, { unreadCount: count });
      }, 300);
      const onVisibility = () => {
        if (document.visibilityState === 'visible') {
          applyBadge();
        }
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
    return undefined;
  }, [unreadNotifications, user, initialDataLoaded]);

  const handleMarkAllRead = useCallback(async () => {
    if (!user) return;
    setNotifications((prev) => markNotificationsReadOptimistic(prev, user.username));
    void syncAppBadgeSafe(0);
    void clearServiceWorkerBadge();
    void syncPushBadgeState(user.username, { markAllRead: true, unreadCount: 0 });
    try {
      const res = await markAllNotificationsReadRequest(user.username);
      setNotifications(res.notifications);
    } catch {
      // ignore transient errors; optimistic state keeps badge cleared
    }
  }, [user]);

  const handleMarkOneRead = useCallback(
    async (notificationId: string) => {
      if (!user) return;
      const optimistic = markNotificationsReadOptimistic(
        notificationsRef.current,
        user.username,
        notificationId
      );
      setNotifications(optimistic);
      const nextCount = computeUnreadCount(optimistic, user.username);
      void syncAppBadgeSafe(nextCount);
      void syncServiceWorkerBadge(nextCount);
      void syncPushBadgeState(user.username, {
        readNotificationId: notificationId,
        unreadCount: nextCount,
      });
      try {
        const res = await markNotificationReadRequest(notificationId, user.username);
        setNotifications(res.notifications);
      } catch {
        // ignore transient errors
      }
    },
    [user]
  );

  const handleOpenNotifications = useCallback(
    (targetNotificationId?: string) => {
      setNotifDrawerOpen(true);
      if (targetNotificationId) {
        setToasts((prev) => prev.filter((item) => item.id !== targetNotificationId));
      } else {
        setToasts([]);
      }
      if (!user) return;
      const hasUnread = computeUnreadCount(notificationsRef.current, user.username) > 0;
      if (hasUnread || targetNotificationId) {
        void handleMarkAllRead();
      }
    },
    [handleMarkAllRead, user]
  );
  openNotificationsRef.current = handleOpenNotifications;

  const handleSelectNotificationTarget = useCallback(
    (notificationId: string) => {
      const notification = notificationsRef.current.find((n) => n.id === notificationId);
      setNotifDrawerOpen(false);
      setToasts((prev) => prev.filter((item) => item.id !== notificationId));
      if (!notification) {
        handleOpenNotifications(notificationId);
        return;
      }
      if (user) {
        const uKey = user.username.trim().toLowerCase();
        const isRead = notification.readBy.some((r) => r.trim().toLowerCase() === uKey);
        if (!isRead) {
          void handleMarkOneRead(notificationId);
        }
      }
      const target = resolveNotificationNavigationTarget({
        notification,
        products,
        quotations,
        backorders,
        customers,
        users,
        userRole: user?.role,
      });
      notificationFocusNonceRef.current += 1;
      setNotificationFocusTarget({
        page: target.page,
        targetId: target.targetId,
        searchQuery: target.searchQuery,
        openDetail: target.openDetail,
        nonce: notificationFocusNonceRef.current,
      });
      navigateToPage(target.page);
    },
    [
      backorders,
      customers,
      handleMarkOneRead,
      handleOpenNotifications,
      navigateToPage,
      products,
      quotations,
      user,
      users,
    ]
  );

  const handleDeleteOneNotification = useCallback(
    async (notificationId: string) => {
      if (!user || !canDeleteNotificationsRole(user.role)) return;
      const prevSnapshot = notificationsRef.current;
      const optimistic = deleteNotificationOptimistic(
        prevSnapshot,
        notificationId
      );
      setNotifications(optimistic);
      setToasts((prev) => prev.filter((item) => item.id !== notificationId));
      const nextCount = computeUnreadCount(optimistic, user.username);
      void syncAppBadgeSafe(nextCount);
      void syncServiceWorkerBadge(nextCount);
      void syncPushBadgeState(user.username, {
        readNotificationId: notificationId,
        unreadCount: nextCount,
      });
      try {
        const res = await deleteNotificationRequest(notificationId, user.username);
        setNotifications(res.notifications);
      } catch (err) {
        setNotifications(prevSnapshot);
        showAlert(
          t('ลบแจ้งเตือนไม่สำเร็จ', 'Delete Failed'),
          err instanceof Error
            ? err.message
            : t('เฉพาะ Super Admin เท่านั้นที่ลบการแจ้งเตือนได้', 'Only Super Admin can delete notifications'),
          'error'
        );
      }
    },
    [user, showAlert, t]
  );

  const handleClearNotifications = async () => {
    if (!user || !canDeleteNotificationsRole(user.role)) return;
    const prevSnapshot = notificationsRef.current;
    setNotifications([]);
    setToasts([]);
    void syncAppBadgeSafe(0);
    void clearServiceWorkerBadge();
    void syncPushBadgeState(user.username, { cleared: true, unreadCount: 0 });
    try {
      const res = await clearNotificationsRequest(user.username);
      setNotifications(res.notifications);
    } catch (err) {
      setNotifications(prevSnapshot);
      showAlert(
        t('ล้างแจ้งเตือนไม่สำเร็จ', 'Clear Failed'),
        err instanceof Error
          ? err.message
          : t('เฉพาะ Super Admin เท่านั้นที่ล้างการแจ้งเตือนทั้งหมดได้', 'Only Super Admin can clear notifications'),
        'error'
      );
    }
  };

  const syncDataRef = useRef(syncData);
  syncDataRef.current = syncData;
  const handleLogoutRef = useRef(handleLogout);
  handleLogoutRef.current = handleLogout;

  const canSeeBackorders = canViewBackorderRecords(user?.role);
  const appShellSyncCounts = useMemo(
    () => ({
      products: products.length,
      customers: customers.length,
      quotations: quotations.length,
      backorders: canSeeBackorders ? backorders.length : undefined,
    }),
    [products.length, customers.length, quotations.length, canSeeBackorders, backorders.length]
  );
  const handleOpenNotificationsToolbar = useCallback(
    () => handleOpenNotifications(),
    [handleOpenNotifications]
  );
  const handleOpenSheetsModalToolbar = useCallback(() => setSheetsModalOpen(true), []);
  const handleManualSyncToolbar = useCallback(() => syncDataRef.current(true), []);
  const handleLogoutToolbar = useCallback(() => handleLogoutRef.current(), []);
  const handleRetryDeadLettersToolbar = useCallback(async () => {
    const res = await retrySyncDeadLetters();
    if (res) {
      setDeadLetterCount(res.deadLetterCount);
    }
  }, []);

  if (!user) {
    return (
      <>
        <LoginView
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onLoginSuccess={handleLoginSuccess}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <AppShell
        user={user}
        activePage={activePage}
        cartCount={draft.items.length}
        backordersCount={canSeeBackorders ? backorders.length : 0}
        unreadNotifications={unreadNotifications}
        wsConnected={wsConnected}
        syncing={syncing}
        lastSyncedAt={lastSyncedAt}
        sheetsConfig={sheetsConfig}
        sheetsSyncing={sheetsSyncing}
        serviceAccountConfigured={serviceAccountStatus.configured}
        serviceAccountMode={serviceAccountStatus.mode}
        syncCounts={appShellSyncCounts}
        products={products}
        isDark={isDark}
        onNavigate={navigateToPage}
        onToggleTheme={toggleTheme}
        onOpenNotifications={handleOpenNotificationsToolbar}
        onOpenSheetsModal={handleOpenSheetsModalToolbar}
        onManualSync={handleManualSyncToolbar}
        onLogout={handleLogoutToolbar}
        deadLetterCount={deadLetterCount}
        onRetryDeadLetters={handleRetryDeadLettersToolbar}
      >
        {!initialDataLoaded && syncing && activePage !== 'guide' ? (
          <PageLoadingSkeleton activePage={activePage} />
        ) : (
          <Suspense fallback={<PageLoadingSkeleton activePage={activePage} />}>
            <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible">
              {activePage === 'home' && (
                <HomePage
                  products={products}
                  backorders={backorders}
                  quotations={quotations}
                  categoryRules={categoryRules}
                  customersCount={customers.length}
                  quotationsCount={quotations.length}
                  notifications={notifications}
                  users={users}
                  onlineUsers={onlineUsers}
                  currentUser={user}
                  unreadNotifications={unreadNotifications}
                  userRole={user.role}
                  onNavigate={navigateToPage}
                  onSelectCategory={(code) => {
                    navigateToPage('products', { categoryFilter: code });
                  }}
                  onOpenNotifications={(notificationId) => handleOpenNotifications(notificationId)}
                  onSelectActivity={handleSelectNotificationTarget}
                  onOpenQuotation={(quoteNumber) => {
                    notificationFocusNonceRef.current += 1;
                    setNotificationFocusTarget({
                      page: 'history',
                      targetId: quoteNumber,
                      searchQuery: quoteNumber,
                      openDetail: true,
                      nonce: notificationFocusNonceRef.current,
                    });
                    navigateToPage('history');
                  }}
                  onOpenBackorder={(backorderId) => {
                    const matched = backorders.find((b) => b.id === backorderId);
                    notificationFocusNonceRef.current += 1;
                    setNotificationFocusTarget({
                      page: 'backorder-records',
                      targetId: backorderId,
                      searchQuery: matched?.poNumber || matched?.customerName || undefined,
                      openDetail: true,
                      nonce: notificationFocusNonceRef.current,
                    });
                    navigateToPage('backorder-records');
                  }}
                />
              )}

              {activePage === 'products' && (
                <ProductsPage
                  products={products}
                  categoryRules={categoryRules}
                  selectedProductIds={selectedProductIds}
                  isEditingQuotation={isEditingQuotation}
                  editingQuoteNumber={isEditingQuotation ? draft.quoteNumber : null}
                  userRole={user.role}
                  initialCategoryFilter={productCategoryFilter}
                  categoryResetVersion={productsNavVersion}
                  focusTarget={
                    notificationFocusTarget?.page === 'products' ? notificationFocusTarget : null
                  }
                  onToggleSelect={handleToggleProductSelection}
                  onCreateProduct={handleCreateProduct}
                  onUpdateProduct={handleUpdateProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onOpenQuotationPage={() => navigateToPage('quotation')}
                />
              )}

              {activePage === 'quotation' && (
                <QuotationPage
                  draft={draft}
                  isEditingMode={isEditingQuotation}
                  products={products}
                  customers={customers}
                  quotations={quotations}
                  userRole={user.role}
                  draftRestoredAt={draftRestoredAt}
                  lastAutoSavedAt={lastAutoSavedAt}
                  onDismissRestoredBanner={() => setDraftRestoredAt(null)}
                  onUpdateDraft={setDraft}
                  onSaveQuotation={handleSaveQuotation}
                  onClearQuotation={handleClearQuotation}
                  onExitEditMode={handleExitEditMode}
                  onCreateCustomProduct={handleCreateCustomProduct}
                  onAlert={showAlert}
                  onPushUndo={pushUndoToast}
                />
              )}

              {activePage === 'history' && (
                <HistoryPage
                  quotations={quotations}
                  customers={customers}
                  currentUsername={user.username}
                  userRole={user.role}
                  canConvertToBackorder={canAccessBackorders(user.role)}
                  focusTarget={
                    notificationFocusTarget?.page === 'history' ? notificationFocusTarget : null
                  }
                  onEditQuotation={handleEditQuotationFromHistory}
                  onConvertToBackorder={handleConvertQuotationToBackorder}
                  onDeleteQuotation={handleDeleteQuotation}
                  onAlert={showAlert}
                />
              )}

              {activePage === 'customers' && (
                <CustomersPage
                  key={`${user.username}:${user.role}`}
                  customers={customers}
                  userRole={user.role}
                  currentUsername={user.username}
                  assignableUsers={assignableUsers}
                  focusTarget={
                    notificationFocusTarget?.page === 'customers' ? notificationFocusTarget : null
                  }
                  onSaveCustomer={handleSaveCustomer}
                  onDeleteCustomer={handleDeleteCustomer}
                  onBulkAssignOwner={handleBulkAssignCustomerOwners}
                  onStartQuoteForCustomer={handleStartQuoteForCustomer}
                />
              )}

              {activePage === 'backorders' && canAccessBackorders(user.role) && (
                <BackorderEntryPage
                  draft={backorderDraft}
                  isEditingMode={isEditingBackorder}
                  products={products}
                  customers={customers}
                  userRole={user.role}
                  savedRecordsCount={backorders.length}
                  onUpdateDraft={setBackorderDraft}
                  onSaveBackorder={handleSaveBackorder}
                  onClearBackorder={handleClearBackorder}
                  onExitEditMode={handleExitBackorderEditMode}
                  onCreateCustomProduct={handleCreateCustomProduct}
                  onOpenRecordsPage={() => navigateToPage('backorder-records')}
                  onAlert={showAlert}
                  onPushUndo={pushUndoToast}
                />
              )}

              {activePage === 'backorder-records' && canViewBackorderRecords(user.role) && (
                <BackorderRecordsPage
                  backorders={backorders}
                  readOnly={!canAccessBackorders(user.role)}
                  focusTarget={
                    notificationFocusTarget?.page === 'backorder-records'
                      ? notificationFocusTarget
                      : null
                  }
                  onOpenEntryPage={() => navigateToPage('backorders')}
                  onEditBackorder={handleEditBackorderFromRecords}
                  onDeleteBackorder={handleDeleteBackorder}
                  onUpdateBackorderImages={handleUpdateBackorderImages}
                  onAlert={showAlert}
                  onStartBackorderForCustomer={handleStartBackorderForCustomer}
                />
              )}

              {activePage === 'users' && user.role === 'Super Admin' && (
                <UsersPage
                  users={users}
                  currentUsername={user.username}
                  focusTarget={
                    notificationFocusTarget?.page === 'users' ? notificationFocusTarget : null
                  }
                  onSaveUser={handleSaveUser}
                  onToggleUserStatus={handleToggleUserStatus}
                  onDeleteUser={handleDeleteUser}
                />
              )}

              {activePage === 'audit-log' && canViewAuditLogs(user.role) && (
                <AuditLogPage
                  auditLogs={auditLogs}
                  focusTarget={
                    notificationFocusTarget?.page === 'audit-log' ? notificationFocusTarget : null
                  }
                  onRefresh={async () => {
                    if (!user) return;
                    const res = await fetchAuditLogsRequest(user.username);
                    setAuditLogs(filterClientAuditLogs(res.auditLogs || []));
                  }}
                  onDeleteEntry={
                    canDeleteAuditLogs(user.role)
                      ? async (id: string) => {
                          if (!user) return;
                          deletedAuditLogIdsRef.current.add(id);
                          knownHashesRef.current = { ...knownHashesRef.current, auditLogs: undefined };
                          // Optimistic update
                          setAuditLogs((prev) => prev.filter((item) => item.id !== id));
                          try {
                            const res = await deleteSingleAuditLogRequest(user.username, id);
                            if (Array.isArray(res.auditLogs)) {
                              setAuditLogs(filterClientAuditLogs(res.auditLogs));
                            }
                          } catch {
                            // Silently ignore or refresh
                          }
                        }
                      : undefined
                  }
                  onDeleteAll={
                    canDeleteAuditLogs(user.role)
                      ? async () => {
                          if (!user) return;
                          let maxMs = Date.now();
                          for (const item of auditLogs) {
                            const parsed = item?.createdAt ? Date.parse(item.createdAt) : NaN;
                            if (Number.isFinite(parsed) && parsed > maxMs) maxMs = parsed;
                          }
                          auditLogsClearedAtRef.current = new Date(maxMs).toISOString();
                          deletedAuditLogIdsRef.current.clear();
                          knownHashesRef.current = { ...knownHashesRef.current, auditLogs: undefined };
                          setAuditLogs([]);
                          try {
                            const res = await deleteAuditLogsRequest(user.username);
                            if (Array.isArray(res.auditLogs)) {
                              setAuditLogs(filterClientAuditLogs(res.auditLogs));
                            }
                          } catch {
                            // Silently ignore or refresh
                          }
                        }
                      : undefined
                  }
                />
              )}

              {activePage === 'guide' && <GuidePage userRole={user.role} />}
            </div>
          </Suspense>
        )}
      </AppShell>

      <UndoToastStack toasts={undoToasts} onDismiss={dismissUndoToast} />

      {!notifDrawerOpen && (
        <NotificationToasts
          toasts={toasts}
          users={users}
          onlineUsers={onlineUsers}
          currentUser={user}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((t) => t.id !== id))
          }
          onSelectNotification={handleSelectNotificationTarget}
        />
      )}

      <NotificationDrawer
        open={notifDrawerOpen}
        onClose={() => setNotifDrawerOpen(false)}
        notifications={notifications}
        users={users}
        onlineUsers={onlineUsers}
        currentUsername={user.username}
        currentUserName={user.name}
        currentRole={user.role}
        wsConnected={wsConnected}
        supabaseLive={supabaseStatus === 'connected'}
        pushSubscriptionState={pushSubscriptionState}
        onMarkOneRead={handleMarkOneRead}
        onSelectNotification={handleSelectNotificationTarget}
        onMarkAllRead={handleMarkAllRead}
        onDeleteOne={canDeleteNotificationsRole(user.role) ? handleDeleteOneNotification : undefined}
        onClearAll={handleClearNotifications}
      />

      {sheetsModalOpen && (
        <Suspense fallback={null}>
          <GoogleSheetsModal
            open={sheetsModalOpen}
            onClose={() => setSheetsModalOpen(false)}
            userRole={user.role}
            googleUser={googleUser}
            needsGoogleAuth={needsGoogleAuth}
            googleSigningIn={googleSigningIn}
            serviceAccount={serviceAccountStatus}
            sheetsConfig={sheetsConfig}
            sheetsSyncing={sheetsSyncing}
            counts={{
              products: products.length,
              customers: customers.length,
              quotations: quotations.length,
              backorders: canAccessBackorders(user.role) ? backorders.length : undefined,
              users: users.length,
            }}
            onGoogleSignIn={handleGoogleSignInAction}
            onGoogleSignOut={handleGoogleSignOutAction}
            onInspectSheet={handleInspectSheetAction}
            onConnectSheet={handleConnectSheetAction}
            onCreateNewSheet={handleCreateNewSheetAction}
            onToggleAutoSync={handleToggleAutoSyncAction}
            onPullNow={handlePullFromSheetsNow}
            onPushNow={handlePushToSheetsNow}
            onDisconnect={handleDisconnectSheetAction}
            onImportBundledCsv={handleImportBundledCsvAction}
            onImportCsvFile={handleImportCsvFileAction}
          />
        </Suspense>
      )}

      <ConfirmDialog
        dialog={dialog}
        onClose={() => setDialog((d) => ({ ...d, open: false }))}
      />

      <OfflineIndicator />
    </>
  );
}
