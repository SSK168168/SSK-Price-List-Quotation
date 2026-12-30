import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  CheckCheck,
  ChevronRight,
  FileText,
  Info,
  Package,
  Trash2,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  ensurePushSubscription,
  getLastPushSubscriptionError,
  getPushServerDiagnostic,
  isWebPushSupported,
  savePushServerUrlOverride,
  sendTestPushNotification,
} from '../services/pushClient';
import {
  clampNotificationSwipeLeft,
  formatNotificationMessageWithActorName,
  groupNotificationsByDate,
  resolveDevicePopupState,
  resolveNotificationActorName,
  resolveNotificationSwipeAxis,
  shouldTriggerNotificationSwipeDelete,
  type ActorNameSource,
} from '../shared/notificationHelpers';
import { canDeleteNotificationsRole } from '../shared/ownershipRules';
import { formatNotificationTimestamp } from '../shared/syncDisplay';
import { isTopmostDialog, shouldHandleEscapeKey } from '../shared/keyboardNav';
import type {
  ActiveUserPresence,
  RealtimeNotification,
  UserAccount,
  UserRole,
} from '../shared/types';

interface NotificationToastProps {
  toasts: RealtimeNotification[];
  users?: ActorNameSource[];
  onlineUsers?: ActiveUserPresence[];
  currentUser?: ActorNameSource | null;
  onDismiss: (id: string) => void;
  onSelectNotification?: (id: string) => void;
}

export const NotificationToasts: React.FC<NotificationToastProps> = ({
  toasts,
  users = [],
  onlineUsers = [],
  currentUser,
  onDismiss,
  onSelectNotification,
}) => {
  const { lang, t } = useLanguage();
  if (toasts.length === 0) return null;

  return createPortal(
    <div
      className="fixed top-[calc(3.5rem+var(--header-safe-top))] sm:top-[calc(4rem+var(--safe-area-top))] left-[max(0.75rem,var(--safe-area-left))] right-[max(0.75rem,var(--safe-area-right))] sm:left-auto sm:right-[max(1.25rem,var(--safe-area-right))] z-[80] flex flex-col gap-2 sm:w-full max-w-sm mx-auto sm:mx-0 pointer-events-none print:hidden"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto macos-sheet p-3 flex items-start gap-2.5 transition-all"
        >
          <button
            type="button"
            onClick={() => onSelectNotification?.(toast.id)}
            className="flex-1 min-w-0 flex items-start gap-2.5 text-left rounded-[10px] p-0.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <div className="mt-0.5 shrink-0 text-[#007AFF] dark:text-[#0A84FF]">
              {toast.category === 'product' && <Package className="w-4 h-4" />}
              {toast.category === 'quotation' && <FileText className="w-4 h-4" />}
              {toast.category === 'backorder' && <Truck className="w-4 h-4" />}
              {toast.category === 'customer' && <Users className="w-4 h-4" />}
              {toast.category === 'user' && <UserCheck className="w-4 h-4" />}
              {toast.category === 'system' && <Info className="w-4 h-4" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {toast.title}
              </div>
              <p className="text-xs text-[var(--macos-text-secondary)] mt-0.5 break-words">
                {formatNotificationMessageWithActorName(
                  toast.message,
                  toast.actor,
                  resolveNotificationActorName(toast.actor, users, onlineUsers, currentUser)
                )}
              </p>
              <div className="text-[11px] text-[var(--macos-text-secondary)] opacity-85 mt-1 tabular-nums">
                {t(
                  `โดย ${resolveNotificationActorName(toast.actor, users, onlineUsers, currentUser)}`,
                  `By ${resolveNotificationActorName(toast.actor, users, onlineUsers, currentUser)}`
                )}{' '}
                · {formatNotificationTimestamp(toast.createdAt, lang, false)}
              </div>
            </div>
            <ChevronRight
              aria-hidden="true"
              className="w-4 h-4 text-[var(--macos-text-secondary)]/60 shrink-0 self-center"
            />
          </button>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={t('ปิดการแจ้งเตือน', 'Dismiss notification')}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
};

interface SwipeableNotificationRowProps {
  id: string;
  category: RealtimeNotification['category'];
  title: string;
  message: string;
  actorDisplayName: string;
  timestampLabel: string;
  isRead: boolean;
  readLabel: string;
  newLabel: string;
  byLabel: string;
  deleteLabel: string;
  onMarkOneRead: (id: string) => void;
  onSelectOne?: (id: string) => void;
  onDeleteOne?: (id: string) => void;
}

const renderCategoryIcon = (category: RealtimeNotification['category']) => {
  switch (category) {
    case 'product':
      return <Package className="w-4 h-4" />;
    case 'quotation':
      return <FileText className="w-4 h-4" />;
    case 'backorder':
      return <Truck className="w-4 h-4" />;
    case 'customer':
      return <Users className="w-4 h-4" />;
    case 'user':
      return <UserCheck className="w-4 h-4" />;
    default:
      return <Info className="w-4 h-4" />;
  }
};

const SwipeableNotificationRow: React.FC<SwipeableNotificationRowProps> = ({
  id,
  category,
  title,
  message,
  actorDisplayName,
  timestampLabel,
  isRead,
  readLabel,
  newLabel,
  byLabel,
  deleteLabel,
  onMarkOneRead,
  onSelectOne,
  onDeleteOne,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockingAxisRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didSwipeRef = useRef(false);
  const deleteTimerRef = useRef<number | null>(null);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const canSwipeDelete = Boolean(onDeleteOne);

  const triggerDelete = () => {
    if (!onDeleteOne || isDeleting) return;
    setIsDeleting(true);
    setDragX(-(rowRef.current?.offsetWidth || 320));
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
    }
    deleteTimerRef.current = window.setTimeout(() => {
      deleteTimerRef.current = null;
      onDeleteOne(id);
    }, 180);
  };

  const resetSwipe = () => {
    startXRef.current = null;
    startYRef.current = null;
    lockingAxisRef.current = 'none';
    setIsDragging(false);
    setDragX(0);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canSwipeDelete || isDeleting || e.touches.length !== 1) return;
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    lockingAxisRef.current = 'none';
    didSwipeRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      !canSwipeDelete ||
      isDeleting ||
      startXRef.current === null ||
      startYRef.current === null ||
      e.touches.length !== 1
    ) {
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;

    if (lockingAxisRef.current === 'none') {
      const nextAxis = resolveNotificationSwipeAxis(dx, dy);
      if (nextAxis === 'none') return;
      if (nextAxis === 'horizontal') {
        lockingAxisRef.current = 'horizontal';
      } else {
        lockingAxisRef.current = 'vertical';
        setIsDragging(false);
        setDragX(0);
        return;
      }
    }

    if (lockingAxisRef.current !== 'horizontal') return;
    e.stopPropagation();
    didSwipeRef.current = true;
    const clamped = clampNotificationSwipeLeft(dx, rowRef.current?.offsetWidth || 360);
    setDragX(clamped);
  };

  const handleTouchEnd = () => {
    if (!canSwipeDelete || isDeleting) return;
    const width = rowRef.current?.offsetWidth || 320;
    if (
      lockingAxisRef.current === 'horizontal' &&
      shouldTriggerNotificationSwipeDelete(dragX, width)
    ) {
      triggerDelete();
      return;
    }
    resetSwipe();
  };

  const handleCardClick = () => {
    if (didSwipeRef.current || isDeleting) {
      didSwipeRef.current = false;
      return;
    }
    onMarkOneRead(id);
    onSelectOne?.(id);
  };

  return (
    <div
      ref={rowRef}
      data-notification-row-id={id}
      data-unread={isRead ? 'false' : 'true'}
      className={`relative rounded-[14px] overflow-hidden border border-[var(--macos-hairline)] shadow-[var(--macos-inner-highlight),0_1px_4px_rgba(0,0,0,0.05)] dark:shadow-[var(--macos-inner-highlight),0_2px_8px_rgba(0,0,0,0.28)] transition-[max-height,opacity,margin] duration-200 ${
        isDeleting ? 'opacity-0 max-h-0 border-transparent' : 'opacity-100 max-h-72'
      }`}
    >
      {/* Right reveal backdrop shown while swiping left */}
      {canSwipeDelete && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 bg-[#FF3B30] dark:bg-[#FF453A] text-white flex items-center justify-end pr-4 gap-2 transition-opacity ${
            dragX < -6 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span className="text-xs font-bold">{deleteLabel}</span>
          <Trash2 className="w-4 h-4 shrink-0" />
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={resetSwipe}
        style={{
          transform: dragX !== 0 ? `translateX(${dragX}px)` : undefined,
          touchAction: 'pan-y',
        }}
        className={`relative flex items-start gap-2.5 p-3 group ${
          isDragging ? 'transition-none' : 'transition-transform duration-200 ease-out'
        } ${
          isRead
            ? 'bg-white/75 dark:bg-white/[0.06]'
            : 'bg-white/95 dark:bg-white/[0.11]'
        } hover:bg-white dark:hover:bg-white/[0.13]`}
      >
        <div
          aria-hidden="true"
          className={`mt-0.5 w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
            isRead
              ? 'bg-black/[0.05] dark:bg-white/[0.09] text-[var(--macos-text-secondary)]'
              : 'bg-[#007AFF]/[0.12] dark:bg-[#0A84FF]/[0.22] text-[var(--macos-accent)]'
          }`}
        >
          {renderCategoryIcon(category)}
        </div>

        <button
          type="button"
          onClick={handleCardClick}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {!isRead && (
                <span
                  aria-label={newLabel}
                  className="w-2 h-2 rounded-full bg-[var(--macos-accent)] shrink-0"
                />
              )}
              <span
                className={`text-xs leading-snug break-words ${
                  isRead
                    ? 'font-medium text-[var(--macos-text)]/90'
                    : 'font-semibold text-[var(--macos-text)]'
                }`}
              >
                {title}
              </span>
            </div>
            <span className="sr-only">{isRead ? readLabel : newLabel}</span>
          </div>
          <p className="text-xs text-[var(--macos-text-secondary)] mt-1 leading-relaxed break-words">
            {message}
          </p>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--macos-text-secondary)] mt-1.5 tabular-nums">
            <span className="min-w-0 break-words font-medium">
              {actorDisplayName ? byLabel : ''}
            </span>
            {actorDisplayName && <span aria-hidden="true">·</span>}
            <span className="shrink-0">{timestampLabel}</span>
          </div>
        </button>

        <ChevronRight
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[var(--macos-text-secondary)]/50 group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] shrink-0 self-center transition-colors pointer-events-none"
        />

        {canSwipeDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerDelete();
            }}
            aria-label={deleteLabel}
            className="shrink-0 -mt-1 -mr-1 min-h-[36px] min-w-[36px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#FF3B30] hover:bg-[#FF3B30]/[0.09] dark:hover:text-[#FF453A] dark:hover:bg-[#FF453A]/15 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: RealtimeNotification[];
  users?: UserAccount[];
  onlineUsers: ActiveUserPresence[];
  currentUsername: string;
  currentUserName?: string;
  currentRole: UserRole;
  wsConnected: boolean;
  supabaseLive?: boolean;
  pushSubscriptionState?: 'idle' | 'connecting' | 'subscribed' | 'unavailable' | 'unsupported';
  onMarkOneRead: (id: string) => void;
  onSelectNotification?: (id: string) => void;
  onMarkAllRead: () => void;
  onDeleteOne?: (id: string) => void;
  onClearAll: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  onClose,
  notifications,
  users = [],
  onlineUsers,
  currentUsername,
  currentUserName,
  currentRole,
  wsConnected,
  supabaseLive = false,
  pushSubscriptionState,
  onMarkOneRead,
  onSelectNotification,
  onMarkAllRead,
  onDeleteOne,
  onClearAll,
}) => {
  const { lang, t } = useLanguage();
  const { isIOS, isInstalled, isGas } = usePWAInstall();
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );
  const [localPushStatus, setLocalPushStatus] = useState<
    'idle' | 'connecting' | 'subscribed' | 'unavailable' | 'unsupported'
  >('idle');
  const [pushTestBusy, setPushTestBusy] = useState(false);
  const [pushTestFeedback, setPushTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [pushErrorDetail, setPushErrorDetail] = useState('');
  const [pushServerInput, setPushServerInput] = useState('');
  const [pushServerInputMsg, setPushServerInputMsg] = useState('');
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const effectivePushStatus =
    localPushStatus === 'subscribed'
      ? 'subscribed'
      : localPushStatus === 'unsupported' || pushSubscriptionState === 'unsupported'
        ? 'unsupported'
        : localPushStatus === 'unavailable'
          ? 'unavailable'
          : pushSubscriptionState === 'subscribed'
            ? 'subscribed'
            : pushSubscriptionState === 'unavailable'
              ? 'unavailable'
              : browserPerm === 'granted'
                ? 'connecting'
                : 'idle';

  useEffect(() => {
    if (!open) {
      setPushTestFeedback(null);
      return;
    }
    let cancelled = false;
    let retryTimer: number | null = null;

    const connectPushAuto = (attempt = 0) => {
      if (cancelled || typeof window === 'undefined' || !('Notification' in window)) return;
      const perm = window.Notification.permission;
      setBrowserPerm(perm);
      if (perm !== 'granted' || !currentUsername) return;
      if (!isWebPushSupported()) {
        setLocalPushStatus('unsupported');
        return;
      }
      setLocalPushStatus('connecting');
      void ensurePushSubscription(currentUsername).then((res) => {
        if (cancelled) return;
        if (res === 'subscribed') {
          setLocalPushStatus('subscribed');
          setPushErrorDetail('');
        } else if (res === 'unsupported') {
          setLocalPushStatus('unsupported');
          setPushErrorDetail(getLastPushSubscriptionError());
        } else {
          setLocalPushStatus('unavailable');
          setPushErrorDetail(getLastPushSubscriptionError());
          const delay = Math.min(15000, 2500 * Math.pow(1.5, attempt));
          retryTimer = window.setTimeout(() => connectPushAuto(attempt + 1), delay);
        }
      });
    };

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserPerm(window.Notification.permission);
      if (window.Notification.permission === 'granted') {
        connectPushAuto(0);
      }
    } else {
      setBrowserPerm('unsupported');
    }

    const onOnline = () => connectPushAuto(0);
    window.addEventListener('online', onOnline);
    const onKey = (e: KeyboardEvent) => {
      if (!shouldHandleEscapeKey(e)) return;
      if (!isTopmostDialog(drawerRef.current)) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose, currentUsername, pushSubscriptionState]);

  const handleRequestPopupPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPerm(result);
      if (result === 'granted' && currentUsername) {
        setLocalPushStatus('connecting');
        const subResult = await ensurePushSubscription(currentUsername, { forceRefreshSw: true });
        setPushErrorDetail(subResult === 'subscribed' ? '' : getLastPushSubscriptionError());
        setLocalPushStatus(
          subResult === 'subscribed'
            ? 'subscribed'
            : subResult === 'unsupported'
              ? 'unsupported'
              : 'unavailable'
        );
      }
    } catch {
      // ignore unsupported permission prompt errors
    }
  };

  const handleRetryPushSubscription = async () => {
    if (!currentUsername || typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    setPushTestFeedback(null);
    setLocalPushStatus('connecting');
    const subResult = await ensurePushSubscription(currentUsername, { forceRefreshSw: true });
    setPushErrorDetail(subResult === 'subscribed' ? '' : getLastPushSubscriptionError());
    setLocalPushStatus(
      subResult === 'subscribed'
        ? 'subscribed'
        : subResult === 'unsupported'
          ? 'unsupported'
          : 'unavailable'
    );
  };

  const handleSendTestPush = async (delaySeconds: number) => {
    if (!currentUsername || pushTestBusy) return;
    setPushTestBusy(true);
    setPushTestFeedback(null);
    try {
      const result = await sendTestPushNotification(currentUsername, { delaySeconds });
      setPushTestFeedback({ ok: result.ok, message: result.message });
      if (!result.ok && result.removedExpired && result.removedExpired > 0) {
        setLocalPushStatus('unavailable');
      }
    } finally {
      setPushTestBusy(false);
    }
  };

  const handleSavePushServerUrl = async () => {
    const saved = savePushServerUrlOverride(pushServerInput);
    if (!saved.ok) {
      setPushServerInputMsg(saved.message);
      return;
    }
    setPushServerInputMsg('');
    setPushServerInput('');
    await handleRetryPushSubscription();
  };

  if (!open) return null;

  const pushDiag = getPushServerDiagnostic();

  const devicePopupState = resolveDevicePopupState({
    hasNotificationApi: typeof window !== 'undefined' && 'Notification' in window,
    permission: browserPerm === 'unsupported' ? undefined : browserPerm,
    isIOS,
    isStandalone: isInstalled,
    isGas,
  });

  const uKey = currentUsername.trim().toLowerCase();
  const canClear = canDeleteNotificationsRole(currentRole);
  const groupedNotifications = groupNotificationsByDate(notifications);

  const groupLabels: Record<'today' | 'yesterday' | 'earlier', string> = {
    today: t('วันนี้', 'Today'),
    yesterday: t('เมื่อวาน', 'Yesterday'),
    earlier: t('ก่อนหน้านี้', 'Earlier'),
  };

  return createPortal(
    <div
      ref={drawerRef}
      className="fixed inset-0 z-[85] flex justify-end print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t('ศูนย์การแจ้งเตือน', 'Notification center')}
    >
      <div
        className="fixed inset-0 bg-black/28 dark:bg-black/52 backdrop-blur-[2px] animate-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full h-full sm:w-[380px] sm:max-w-[calc(100vw-24px-var(--safe-area-left)-var(--safe-area-right))] sm:h-[calc(100dvh-max(0.75rem,var(--safe-area-top))-max(0.75rem,var(--safe-area-bottom)))] sm:mt-[max(0.75rem,var(--safe-area-top))] sm:mb-[max(0.75rem,var(--safe-area-bottom))] sm:mr-[max(0.75rem,var(--safe-area-right))] rounded-none sm:rounded-[20px] bg-[var(--macos-surface-solid)] sm:bg-[rgba(246,248,252,0.92)] sm:dark:bg-[rgba(24,24,28,0.90)] sm:backdrop-blur-2xl sm:backdrop-saturate-[1.8] border-0 sm:border sm:border-[var(--macos-hairline)] flex flex-col overflow-hidden shadow-[var(--macos-inner-highlight),0_20px_50px_rgba(0,0,0,0.22)] dark:shadow-[var(--macos-inner-highlight),0_24px_60px_rgba(0,0,0,0.58)] pt-[var(--header-safe-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] sm:pt-0 sm:pb-0 sm:pl-0 sm:pr-0 animate-drawer-right">
        <div className="shrink-0 px-4 py-3.5 border-b border-[var(--macos-hairline)] bg-white/50 dark:bg-white/[0.04] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/[0.12] dark:bg-[#0A84FF]/[0.20] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--macos-text)] truncate">
                {t('การแจ้งเตือน', 'Notifications')}
              </h2>
              <p className="text-[11px] text-[var(--macos-text-secondary)] truncate tabular-nums">
                {supabaseLive || wsConnected
                  ? t('เชื่อมต่อฐานข้อมูลปกติ', 'Connected')
                  : t('กำลังเชื่อมต่อใหม่...', 'Reconnecting...')}{' '}
                · {t(`ออนไลน์ ${onlineUsers.length} คน`, `${onlineUsers.length} Online`)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดหน้าต่างแจ้งเตือน', 'Close notifications')}
            className="macos-modal-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Desktop / Mobile / iOS PWA Popup Permission Banner */}
        {devicePopupState === 'default' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#007AFF]/[0.08] dark:bg-[#0A84FF]/[0.14] border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[var(--macos-text)] min-w-0">
              <BellRing className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
              <span className="min-w-0 break-words">
                {t('เปิดป๊อบอัพแจ้งเตือนบนอุปกรณ์', 'Enable device popup alerts')}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRequestPopupPermission}
              className="shrink-0 min-h-[36px] px-3.5 py-1 rounded-full text-xs font-semibold macos-nav-active cursor-pointer"
            >
              {t('อนุญาต', 'Enable')}
            </button>
          </div>
        )}

        {devicePopupState === 'granted' && effectivePushStatus === 'subscribed' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#34C759]/[0.10] dark:bg-[#30D158]/[0.14] border-b border-[var(--macos-hairline-subtle)] space-y-2">
            <div className="flex items-start gap-2 text-[11px] font-medium text-[#1D7F3C] dark:text-[#30D158] leading-snug">
              <BellRing className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {t(
                  'เปิดรับแจ้งเตือนนอกแอปแล้ว (แจ้งเตือนได้แม้ปิดแอป/ปัดออกบนมือถือและแท็บเล็ต)',
                  'Background push alerts active even when the app is closed or swiped away'
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={pushTestBusy}
                onClick={() => void handleSendTestPush(0)}
                className="min-h-[30px] px-3 py-1 rounded-full text-[11px] font-semibold bg-white/85 dark:bg-white/[0.12] border border-[#34C759]/30 dark:border-[#30D158]/35 text-[#1D7F3C] dark:text-[#30D158] hover:bg-white dark:hover:bg-white/[0.18] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {t('ทดสอบตอนนี้', 'Test Now')}
              </button>
              <button
                type="button"
                disabled={pushTestBusy}
                onClick={() => void handleSendTestPush(5)}
                className="min-h-[30px] px-3 py-1 rounded-full text-[11px] font-semibold bg-[#1D7F3C] dark:bg-[#30D158] text-white dark:text-[#0B2E16] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {t('ทดสอบ 5 วิ (ปิดแอป)', 'Test 5s (Close App)')}
              </button>
            </div>
            {pushTestFeedback && (
              <p
                className={`text-[11px] leading-snug ${
                  pushTestFeedback.ok
                    ? 'text-[#1D7F3C] dark:text-[#30D158]'
                    : 'text-[#C93400] dark:text-[#FF9F0A]'
                }`}
              >
                {pushTestFeedback.message}
              </p>
            )}
          </div>
        )}

        {devicePopupState === 'granted' && effectivePushStatus === 'connecting' && (
          <div className="shrink-0 px-4 py-2 bg-[#007AFF]/[0.06] dark:bg-[#0A84FF]/[0.12] border-b border-[var(--macos-hairline-subtle)] flex items-center gap-2 text-[11px] text-[var(--macos-text-secondary)]">
            <BellRing className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF] shrink-0 animate-pulse" />
            <span>
              {t(
                'กำลังลงทะเบียนอุปกรณ์สำหรับรับแจ้งเตือนตอนปิดแอป...',
                'Registering this device for closed-app push notifications...'
              )}
            </span>
          </div>
        )}

        {devicePopupState === 'granted' && effectivePushStatus === 'unavailable' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.14] border-b border-[var(--macos-hairline-subtle)] space-y-2">
            <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              {pushDiag.missingServerOnStaticHost
                ? t(
                    'เว็บ Static (Vercel / GitHub Pages) ไม่มีเซิร์ฟเวอร์แจ้งเตือนในตัว กรุณาระบุ URL ของเซิร์ฟเวอร์ Node (เช่น Render / Cloud Run) หรือเปิดติดตั้งแอปจากลิงก์เซิร์ฟเวอร์ Node โดยตรง',
                    'Static hosting (Vercel / GitHub Pages) has no built-in push server. Enter your Node server URL below (e.g. Render / Cloud Run) or install the app directly from the Node server URL.'
                  )
                : t(
                    'อนุญาตแจ้งเตือนแล้ว แต่ลงทะเบียนอุปกรณ์กับเซิร์ฟเวอร์แจ้งเตือนพื้นหลังยังไม่สำเร็จ (ป๊อบอัพตอนเปิดแอปยังทำงานปกติ)',
                    'Notification permission is granted, but background push registration failed. In-app alerts still work.'
                  )}
            </p>
            {(pushErrorDetail || getLastPushSubscriptionError()) && (
              <p className="text-[11px] font-mono text-amber-950/85 dark:text-amber-100/90 break-words bg-black/[0.04] dark:bg-black/25 rounded-[8px] px-2.5 py-1.5">
                {t('สาเหตุ', 'Detail')}: {pushErrorDetail || getLastPushSubscriptionError()}
                {pushDiag.apiBase ? ` · server: ${pushDiag.apiBase}` : ''}
              </p>
            )}
            {(pushDiag.missingServerOnStaticHost ||
              (pushErrorDetail || getLastPushSubscriptionError()).includes('404')) && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={pushServerInput}
                    onChange={(e) => {
                      setPushServerInput(e.target.value);
                      if (pushServerInputMsg) setPushServerInputMsg('');
                    }}
                    placeholder="https://your-node-server.onrender.com"
                    aria-label={t('URL เซิร์ฟเวอร์ Node แจ้งเตือน', 'Node push server URL')}
                    className="flex-1 min-w-0 min-h-[34px] px-3 py-1 rounded-full text-[11px] bg-white/90 dark:bg-[#2C2C2E] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[var(--macos-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/35"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSavePushServerUrl()}
                    className="shrink-0 min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold bg-[#007AFF] hover:bg-[#006BE0] text-white transition-colors cursor-pointer"
                  >
                    {t('เชื่อมต่อ', 'Connect')}
                  </button>
                </div>
                {pushServerInputMsg && (
                  <p className="text-[11px] text-[#C93400] dark:text-[#FF9F0A]">
                    {pushServerInputMsg}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleRetryPushSubscription()}
              className="min-h-[32px] px-3.5 py-1 rounded-full text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
            >
              {t('ลองเชื่อมต่อใหม่', 'Retry Connection')}
            </button>
          </div>
        )}

        {devicePopupState === 'granted' && effectivePushStatus === 'unsupported' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#F2F2F7]/80 dark:bg-[#1E1E22]/80 border-b border-[var(--macos-hairline-subtle)] text-[11px] text-[var(--macos-text-secondary)] leading-relaxed">
            {t(
              'เบราว์เซอร์หรือโหมดที่เปิดอยู่ไม่รองรับ Web Push ตอนปิดแอป (ป๊อบอัพตอนเปิดแอปยังทำงานปกติ)',
              'This browser context does not support closed-app Web Push. In-app notifications remain active.'
            )}
          </div>
        )}

        {devicePopupState === 'ios-install-required' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.14] border-b border-[var(--macos-hairline-subtle)] text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            {t(
              'iPhone / iPad: แตะปุ่ม แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนแอปบนหน้าจอเพื่อเปิดใช้ป๊อบอัพแจ้งเตือนบนอุปกรณ์ (iOS 16.4+)',
              'iPhone / iPad: Tap Share → Add to Home Screen and open from the Home Screen icon to enable device popup alerts (iOS 16.4+).'
            )}
          </div>
        )}

        {devicePopupState === 'denied' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#F2F2F7]/80 dark:bg-[#1E1E22]/80 border-b border-[var(--macos-hairline-subtle)] text-xs text-[var(--macos-text-secondary)] leading-relaxed">
            {t(
              'เบราว์เซอร์ปิดกั้นป๊อบอัพแจ้งเตือนบนอุปกรณ์อยู่ — สามารถเปิดอนุญาตได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์ (ป๊อบอัพในหน้าแอปยังคงทำงานปกติ)',
              'Device popup notifications are blocked in browser settings. You can re-enable them in site settings (in-app popups remain active).'
            )}
          </div>
        )}

        {devicePopupState === 'gas-iframe' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#F2F2F7]/80 dark:bg-[#1E1E22]/80 border-b border-[var(--macos-hairline-subtle)] text-xs text-[var(--macos-text-secondary)] leading-relaxed">
            {t(
              'หน้าต่าง Google Apps Script รองรับป๊อบอัพภายในหน้าแอป หากต้องการป๊อบอัพแจ้งเตือนระดับเครื่องและป้ายตัวเลขไอคอนแอป แนะนำให้เปิดใช้งานผ่านลิงก์เว็บ PWA (เช่น Vercel / GitHub Pages)',
              'Device-level popup alerts and app badges require opening the standalone PWA URL (e.g., Vercel or GitHub Pages); in-app popups work normally here.'
            )}
          </div>
        )}

        {/* Active online users */}
        {onlineUsers.length > 0 && (
          <div className="shrink-0 px-4 py-2.5 bg-white/40 dark:bg-white/[0.03] border-b border-[var(--macos-hairline-subtle)]">
            <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1.5">
              {t('ผู้ใช้งานที่เชื่อมต่อขณะนี้', 'Active Connected Users')}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--macos-text)]">
              {onlineUsers.map((u) => (
                <span key={u.username} className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full bg-[#34C759] dark:bg-[#30D158] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-medium break-words">{u.name?.trim() || u.username}</span>
                  <span className="text-[var(--macos-text-secondary)] shrink-0">({u.role})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="shrink-0 px-4 py-2 border-b border-[var(--macos-hairline-subtle)] bg-white/30 dark:bg-white/[0.02] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:opacity-80 px-1 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4 shrink-0" />
            <span>{t('อ่านแล้วทั้งหมด', 'Mark all read')}</span>
          </button>
          {canClear && notifications.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] inline-flex items-center gap-1 text-xs font-medium text-[#FF3B30] dark:text-[#FF453A] hover:opacity-80 px-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('ล้างทั้งหมด', 'Clear all')}</span>
            </button>
          )}
        </div>

        {/* Grouped Cards Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch overscroll-contain p-3 space-y-4">
          {groupedNotifications.length === 0 ? (
            <div className="py-16 text-center px-6">
              <Bell className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto mb-2" />
              <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
                {t('ยังไม่มีประวัติการแจ้งเตือน', 'No notifications yet')}
              </p>
            </div>
          ) : (
            groupedNotifications.map((group) => (
              <section key={group.key} aria-label={groupLabels[group.key]} className="space-y-2">
                <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.02em] text-[var(--macos-text-secondary)]">
                  {groupLabels[group.key]}
                </h3>
                <div className="space-y-2">
                  {group.items.map((n) => {
                    const isRead = n.readBy.some((r) => r.trim().toLowerCase() === uKey);
                    const actorDisplayName = resolveNotificationActorName(
                      n.actor,
                      users,
                      onlineUsers,
                      { username: currentUsername, name: currentUserName }
                    );
                    const displayMessage = formatNotificationMessageWithActorName(
                      n.message,
                      n.actor,
                      actorDisplayName
                    );
                    return (
                      <SwipeableNotificationRow
                        key={n.id}
                        id={n.id}
                        category={n.category}
                        title={n.title}
                        message={displayMessage}
                        actorDisplayName={actorDisplayName}
                        timestampLabel={formatNotificationTimestamp(n.createdAt, lang, true)}
                        isRead={isRead}
                        readLabel={t('อ่านแล้ว', 'Read')}
                        newLabel={t('ใหม่', 'New')}
                        byLabel={t(`โดย ${actorDisplayName}`, `By ${actorDisplayName}`)}
                        deleteLabel={t('ลบรายการ', 'Delete')}
                        onMarkOneRead={onMarkOneRead}
                        onSelectOne={onSelectNotification}
                        onDeleteOne={canClear ? onDeleteOne : undefined}
                      />
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
};
