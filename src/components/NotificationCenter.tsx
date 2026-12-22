import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  CheckCheck,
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
  getPushServerDiagnostic,
  isWebPushSupported,
} from '../services/pushClient';
import {
  clampNotificationSwipeLeft,
  formatNotificationMessageWithActorName,
  resolveDevicePopupState,
  resolveNotificationActorName,
  resolveNotificationSwipeAxis,
  shouldTriggerNotificationSwipeDelete,
  type ActorNameSource,
} from '../shared/notificationHelpers';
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
      className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] left-3 right-3 sm:left-auto sm:right-5 z-[80] flex flex-col gap-2 sm:w-full max-w-sm mx-auto sm:mx-0 pointer-events-none print:hidden"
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
  onDeleteOne?: (id: string) => void;
}

const SwipeableNotificationRow: React.FC<SwipeableNotificationRowProps> = ({
  id,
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
  onDeleteOne,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockingAxisRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didSwipeRef = useRef(false);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const canSwipeDelete = Boolean(onDeleteOne);

  const triggerDelete = () => {
    if (!onDeleteOne || isDeleting) return;
    setIsDeleting(true);
    setDragX(-(rowRef.current?.offsetWidth || 320));
    window.setTimeout(() => {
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
  };

  return (
    <div
      ref={rowRef}
      data-notification-row-id={id}
      className={`relative overflow-hidden transition-[max-height,opacity] duration-200 ${
        isDeleting ? 'opacity-0 max-h-0' : 'opacity-100 max-h-60'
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
        className={`relative flex items-start gap-2 px-4 py-3.5 group ${
          isDragging ? 'transition-none' : 'transition-transform duration-200 ease-out'
        } ${
          isRead
            ? 'bg-[var(--macos-surface)]'
            : 'bg-[#007AFF]/[0.06] dark:bg-[#0A84FF]/[0.12]'
        } hover:bg-black/[0.03] dark:hover:bg-white/[0.05]`}
      >
        <button
          type="button"
          onClick={handleCardClick}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              {title}
            </span>
            <span
              className={`text-[11px] font-semibold shrink-0 ${
                isRead
                  ? 'text-[#34C759] dark:text-[#30D158]'
                  : 'text-[#007AFF] dark:text-[#0A84FF]'
              }`}
            >
              {isRead ? readLabel : newLabel}
            </span>
          </div>
          <p className="text-xs text-[var(--macos-text-secondary)] mt-1 leading-relaxed break-words">
            {message}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-[var(--macos-text-secondary)] opacity-80 mt-1.5 tabular-nums">
            <span className="truncate">{byLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{timestampLabel}</span>
          </div>
        </button>

        {canSwipeDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerDelete();
            }}
            aria-label={deleteLabel}
            title={deleteLabel}
            className="shrink-0 mt-0.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#FF3B30] hover:bg-[#FF3B30]/[0.09] dark:hover:text-[#FF453A] dark:hover:bg-[#FF453A]/15 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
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
    if (!open) return;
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
        } else if (res === 'unsupported') {
          setLocalPushStatus('unsupported');
        } else {
          setLocalPushStatus('unavailable');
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
        const subResult = await ensurePushSubscription(currentUsername);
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
    setLocalPushStatus('connecting');
    const subResult = await ensurePushSubscription(currentUsername);
    setLocalPushStatus(
      subResult === 'subscribed'
        ? 'subscribed'
        : subResult === 'unsupported'
          ? 'unsupported'
          : 'unavailable'
    );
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
  const canClear = currentRole === 'Super Admin' || currentRole === 'Admin';

  return createPortal(
      <div
        ref={drawerRef}
        className="fixed inset-0 z-[85] flex justify-end bg-black/35 dark:bg-black/60 backdrop-blur-md print:hidden"
        role="dialog"
        aria-modal="true"
        aria-label={t('ศูนย์การแจ้งเตือน', 'Notification center')}
      >
        <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
        <aside className="relative z-10 w-full sm:max-w-md bg-[var(--macos-surface)] border-l border-[var(--macos-hairline)] h-full max-h-dvh flex flex-col overflow-hidden shadow-[var(--macos-shadow-sheet)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="shrink-0 macos-toolbar px-4 py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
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
              className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Desktop / Mobile / iOS PWA Popup Permission Banner */}
          {devicePopupState === 'default' && (
            <div className="px-4 py-2.5 bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/[0.14] border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] min-w-0">
                <BellRing className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
                <span className="truncate">
                  {t('เปิดป๊อบอัพแจ้งเตือนบนอุปกรณ์', 'Enable device popup alerts')}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestPopupPermission}
                className="shrink-0 min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]"
              >
                {t('อนุญาต', 'Enable')}
              </button>
            </div>
          )}

          {devicePopupState === 'granted' && effectivePushStatus === 'subscribed' && (
            <div className="px-4 py-2 bg-[#34C759]/[0.10] dark:bg-[#30D158]/[0.14] border-b border-[var(--macos-hairline-subtle)] flex items-center gap-2 text-[11px] font-medium text-[#1D7F3C] dark:text-[#30D158]">
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t(
                  'เปิดรับแจ้งเตือนนอกแอปแล้ว (แจ้งเตือนได้แม้ปิดแอปบนมือถือ/แท็บเล็ต)',
                  'Background push alerts active even when the app is closed'
                )}
              </span>
            </div>
          )}

          {devicePopupState === 'granted' && effectivePushStatus === 'unavailable' && (
            <div className="px-4 py-2.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.14] border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span className="leading-relaxed">
                {pushDiag.missingServerOnStaticHost
                  ? t(
                      'ยังเชื่อมต่อแจ้งเตือนตอนปิดแอปไม่ได้: ไม่พบ URL ของ Node Push Server (กรุณาตั้งค่า Web Push Relay ใน Google Sheets แล้วรีเฟรชแอป)',
                      'Closed-app push unavailable: Node Push Server URL is not configured yet.'
                    )
                  : t(
                      'เชื่อมต่อเซิร์ฟเวอร์แจ้งเตือนปิดแอปไม่สำเร็จ (Node Server อาจปิดอยู่หรือติดสิทธิ์เข้าถึง) — ป๊อบอัพขณะเปิดแอปยังใช้งานได้ปกติ',
                      'Unable to reach the background push server right now (in-app alerts remain active).'
                    )}
              </span>
              <button
                type="button"
                onClick={() => {
                  void handleRetryPushSubscription();
                }}
                className="shrink-0 min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold bg-[#FF9500] hover:bg-[#E08600] text-white transition-colors"
              >
                {t('เชื่อมต่อใหม่', 'Retry')}
              </button>
            </div>
          )}

          {devicePopupState === 'ios-install-required' && (
            <div className="px-4 py-2.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.14] border-b border-[var(--macos-hairline-subtle)] text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {t(
                'iPhone / iPad: แตะปุ่ม แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนแอปบนหน้าจอเพื่อเปิดใช้ป๊อบอัพแจ้งเตือนบนอุปกรณ์ (iOS 16.4+)',
                'iPhone / iPad: Tap Share → Add to Home Screen and open from the Home Screen icon to enable device popup alerts (iOS 16.4+).'
              )}
            </div>
          )}

          {devicePopupState === 'denied' && (
            <div className="px-4 py-2.5 bg-[#F2F2F7] dark:bg-[#1E1E22] border-b border-[var(--macos-hairline-subtle)] text-xs text-[var(--macos-text-secondary)] leading-relaxed">
              {t(
                'เบราว์เซอร์ปิดกั้นป๊อบอัพแจ้งเตือนบนอุปกรณ์อยู่ — สามารถเปิดอนุญาตได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์ (ป๊อบอัพในหน้าแอปยังคงทำงานปกติ)',
                'Device popup notifications are blocked in browser settings. You can re-enable them in site settings (in-app popups remain active).'
              )}
            </div>
          )}

          {devicePopupState === 'gas-iframe' && (
            <div className="px-4 py-2.5 bg-[#F2F2F7] dark:bg-[#1E1E22] border-b border-[var(--macos-hairline-subtle)] text-xs text-[var(--macos-text-secondary)] leading-relaxed">
              {t(
                'หน้าต่าง Google Apps Script รองรับป๊อบอัพภายในหน้าแอป หากต้องการป๊อบอัพแจ้งเตือนระดับเครื่องและป้ายตัวเลขไอคอนแอป แนะนำให้เปิดใช้งานผ่านลิงก์เว็บ PWA (เช่น Vercel / GitHub Pages)',
                'Device-level popup alerts and app badges require opening the standalone PWA URL (e.g., Vercel or GitHub Pages); in-app popups work normally here.'
              )}
            </div>
          )}

          {/* Active online users */}
          {onlineUsers.length > 0 && (
            <div className="px-4 py-2.5 bg-[#F5F5F7]/80 dark:bg-[#1E1E22]/75 border-b border-[var(--macos-hairline-subtle)]">
              <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1.5">
                {t('ผู้ใช้งานที่เชื่อมต่อขณะนี้', 'Active Connected Users')}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
                {onlineUsers.map((u) => (
                  <span key={u.username} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full bg-[#34C759] dark:bg-[#30D158]"
                      aria-hidden="true"
                    />
                    <span className="font-medium">{u.name}</span>
                    <span className="text-[var(--macos-text-secondary)]">({u.role})</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Toolbar */}
          <div className="shrink-0 px-4 py-2 border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline py-1 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              <span>{t('ทำเครื่องหมายอ่านแล้วทั้งหมด', 'Mark all as read')}</span>
            </button>
            {canClear && notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#FF3B30] dark:text-[#FF453A] hover:underline py-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('ล้างรายการ', 'Clear all')}</span>
              </button>
            )}
          </div>

          {/* Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch divide-y divide-[var(--macos-hairline-subtle)]">
            {notifications.length === 0 ? (
              <div className="py-16 text-center px-6">
                <Bell className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto mb-2" />
                <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
                  {t('ยังไม่มีประวัติการแจ้งเตือน', 'No notifications yet')}
                </p>
              </div>
            ) : (
            notifications.map((n) => {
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
                  onDeleteOne={onDeleteOne}
                />
              );
            })
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
};
