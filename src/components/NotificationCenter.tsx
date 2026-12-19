import React, { useEffect, useState } from 'react';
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
import { ensurePushSubscription, isWebPushSupported } from '../services/pushClient';
import { resolveDevicePopupState } from '../shared/notificationHelpers';
import { formatNotificationTimestamp } from '../shared/syncDisplay';
import type {
  ActiveUserPresence,
  RealtimeNotification,
  UserRole,
} from '../shared/types';

interface NotificationToastProps {
  toasts: RealtimeNotification[];
  onDismiss: (id: string) => void;
  onSelectNotification?: (id: string) => void;
}

export const NotificationToasts: React.FC<NotificationToastProps> = ({
  toasts,
  onDismiss,
  onSelectNotification,
}) => {
  const { lang, t } = useLanguage();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] left-3 right-3 sm:left-auto sm:right-5 z-[80] flex flex-col gap-2 sm:w-full max-w-sm mx-auto sm:mx-0 pointer-events-none print:hidden"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-3 flex items-start gap-2.5 transition-all"
        >
          <button
            type="button"
            onClick={() => onSelectNotification?.(toast.id)}
            className="flex-1 min-w-0 flex items-start gap-2.5 text-left rounded-lg p-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="mt-0.5 shrink-0 text-[#16325C] dark:text-sky-400">
              {toast.category === 'product' && <Package className="w-4 h-4" />}
              {toast.category === 'quotation' && <FileText className="w-4 h-4" />}
              {toast.category === 'backorder' && <Truck className="w-4 h-4" />}
              {toast.category === 'customer' && <Users className="w-4 h-4" />}
              {toast.category === 'user' && <UserCheck className="w-4 h-4" />}
              {toast.category === 'system' && <Info className="w-4 h-4" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {toast.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                {toast.message}
              </p>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                {formatNotificationTimestamp(toast.createdAt, lang, false)}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={t('ปิดการแจ้งเตือน', 'Dismiss notification')}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: RealtimeNotification[];
  onlineUsers: ActiveUserPresence[];
  currentUsername: string;
  currentRole: UserRole;
  wsConnected: boolean;
  supabaseLive?: boolean;
  onMarkOneRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  onClose,
  notifications,
  onlineUsers,
  currentUsername,
  currentRole,
  wsConnected,
  supabaseLive = false,
  onMarkOneRead,
  onMarkAllRead,
  onClearAll,
}) => {
  const { lang, t } = useLanguage();
  const { isIOS, isInstalled, isGas } = usePWAInstall();
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );
  const [pushStatus, setPushStatus] = useState<'idle' | 'subscribed' | 'unavailable' | 'unsupported'>('idle');

  useEffect(() => {
    if (!open) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm = window.Notification.permission;
      setBrowserPerm(perm);
      if (perm === 'granted' && currentUsername) {
        if (!isWebPushSupported()) {
          setPushStatus('unsupported');
        } else {
          void ensurePushSubscription(currentUsername).then((res) => {
            setPushStatus(res === 'subscribed' ? 'subscribed' : res === 'unsupported' ? 'unsupported' : 'unavailable');
          });
        }
      }
    } else {
      setBrowserPerm('unsupported');
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, currentUsername]);

  const handleRequestPopupPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPerm(result);
      if (result === 'granted' && currentUsername) {
        const subResult = await ensurePushSubscription(currentUsername);
        setPushStatus(subResult === 'subscribed' ? 'subscribed' : subResult === 'unsupported' ? 'unsupported' : 'unavailable');
      }
    } catch {
      // ignore unsupported permission prompt errors
    }
  };

  const handleRetryPushSubscription = async () => {
    if (!currentUsername) return;
    const subResult = await ensurePushSubscription(currentUsername);
    setPushStatus(subResult === 'subscribed' ? 'subscribed' : subResult === 'unsupported' ? 'unsupported' : 'unavailable');
  };

  if (!open) return null;

  const devicePopupState = resolveDevicePopupState({
    hasNotificationApi: typeof window !== 'undefined' && 'Notification' in window,
    permission: browserPerm === 'unsupported' ? undefined : browserPerm,
    isIOS,
    isStandalone: isInstalled,
    isGas,
  });

  const uKey = currentUsername.trim().toLowerCase();
  const canClear = currentRole === 'Super Admin' || currentRole === 'Admin';

  return (
    <div
      className="fixed inset-0 z-[85] flex justify-end bg-slate-950/50 backdrop-blur-xs print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t('ศูนย์การแจ้งเตือนระบบ', 'System notification center')}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full sm:max-w-md bg-white dark:bg-[#111A29] border-l border-slate-200 dark:border-slate-800 h-[100dvh] flex flex-col shadow-2xl">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-5 h-5 text-[#16325C] dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {t('การแจ้งเตือนระบบ', 'System Notifications')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Desktop / Mobile / iOS PWA Popup Permission Banner */}
        {devicePopupState === 'default' && (
          <div className="px-4 py-2.5 bg-sky-50/80 dark:bg-sky-950/30 border-b border-sky-200 dark:border-sky-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 min-w-0">
              <BellRing className="w-4 h-4 text-[#16325C] dark:text-sky-400 shrink-0" />
              <span className="truncate">
                {t('เปิดป๊อบอัพแจ้งเตือนบนอุปกรณ์', 'Enable device popup alerts')}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRequestPopupPermission}
              className="shrink-0 min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white"
            >
              {t('อนุญาต', 'Enable')}
            </button>
          </div>
        )}

        {devicePopupState === 'granted' && pushStatus === 'subscribed' && (
          <div className="px-4 py-2 bg-emerald-50/80 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-200">
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t(
                'เปิดรับแจ้งเตือนนอกแอปแล้ว (แจ้งเตือนได้แม้ปิดแอปบนมือถือ/แท็บเล็ต)',
                'Background push alerts active even when the app is closed'
              )}
            </span>
          </div>
        )}

        {devicePopupState === 'granted' && pushStatus === 'unavailable' && (
          <div className="px-4 py-2 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
            <span className="min-w-0">
              {t(
                'ยังเชื่อมต่อบริการแจ้งเตือนขณะปิดแอปไม่สำเร็จ',
                'Could not connect background push service yet'
              )}
            </span>
            <button
              type="button"
              onClick={handleRetryPushSubscription}
              className="shrink-0 min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
            >
              {t('ลองใหม่', 'Retry')}
            </button>
          </div>
        )}

        {devicePopupState === 'ios-install-required' && (
          <div className="px-4 py-2.5 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            {t(
              'iPhone / iPad: แตะปุ่ม แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนแอปบนหน้าจอเพื่อเปิดใช้ป๊อบอัพแจ้งเตือนบนอุปกรณ์ (iOS 16.4+)',
              'iPhone / iPad: Tap Share → Add to Home Screen and open from the Home Screen icon to enable device popup alerts (iOS 16.4+).'
            )}
          </div>
        )}

        {devicePopupState === 'denied' && (
          <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'เบราว์เซอร์ปิดกั้นป๊อบอัพแจ้งเตือนบนอุปกรณ์อยู่ — สามารถเปิดอนุญาตได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์ (ป๊อบอัพในหน้าแอปยังคงทำงานปกติ)',
              'Device popup notifications are blocked in browser settings. You can re-enable them in site settings (in-app popups remain active).'
            )}
          </div>
        )}

        {devicePopupState === 'gas-iframe' && (
          <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'หน้าต่าง Google Apps Script รองรับป๊อบอัพภายในหน้าแอป หากต้องการป๊อบอัพแจ้งเตือนระดับเครื่องและป้ายตัวเลขไอคอนแอป แนะนำให้เปิดใช้งานผ่านลิงก์เว็บ PWA (เช่น Vercel / GitHub Pages)',
              'Device-level popup alerts and app badges require opening the standalone PWA URL (e.g., Vercel or GitHub Pages); in-app popups work normally here.'
            )}
          </div>
        )}

        {/* Active online users */}
        {onlineUsers.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              {t('ผู้ใช้งานที่เชื่อมต่อขณะนี้', 'Active Connected Users')}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700 dark:text-slate-300">
              {onlineUsers.map((u) => (
                <span key={u.username} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  <span className="font-medium">{u.name}</span>
                  <span className="text-slate-400">({u.role})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16325C] dark:text-sky-400 hover:underline py-1"
          >
            <CheckCheck className="w-4 h-4" />
            <span>{t('ทำเครื่องหมายอ่านแล้วทั้งหมด', 'Mark all as read')}</span>
          </button>
          {canClear && notifications.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline py-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('ล้างรายการ', 'Clear all')}</span>
            </button>
          )}
        </div>

        {/* Feed */}
        <div className="flex-1 overflow-y-auto scroll-touch divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <div className="py-16 text-center px-6">
              <Bell className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                {t('ยังไม่มีประวัติการแจ้งเตือน', 'No notifications yet')}
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const isRead = n.readBy.some((r) => r.trim().toLowerCase() === uKey);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onMarkOneRead(n.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                    isRead
                      ? 'bg-white dark:bg-[#111A29]'
                      : 'bg-sky-50/70 dark:bg-sky-950/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        isRead
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#16325C] dark:text-sky-400'
                      }`}
                    >
                      {isRead ? t('อ่านแล้ว', 'Read') : t('ใหม่', 'New')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {n.message}
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500 mt-1.5 tabular-nums">
                    <span>{t(`โดย ${n.actor}`, `By ${n.actor}`)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatNotificationTimestamp(n.createdAt, lang, true)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
