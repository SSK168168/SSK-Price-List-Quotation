import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BookOpen,
  ChevronDown,
  ClipboardList,
  Clock,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Package,
  RefreshCw,
  ShieldCheck,
  Sun,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  canAccessBackorders,
  canViewBackorderRecords,
} from '../shared/backorderUtils';
import { canViewAuditLogs } from '../shared/auditLog';
import { resolvePublicAssetUrl } from '../shared/gasRemoteHelpers';
import { buildSyncStatusDisplay } from '../shared/syncDisplay';
import {
  focusActiveSearchInput,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldHandleGlobalSearchShortcut,
} from '../shared/keyboardNav';
import type { PageId, SheetsSyncConfig, UserAccount } from '../shared/types';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';
import { PullToRefreshContainer } from './PullToRefreshContainer';
import { useBackHandler } from '../hooks/useBackHandler';

interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  badge?: number;
  superAdminOnly?: boolean;
  adminOrSuperAdminOnly?: boolean;
  backorderViewOnly?: boolean;
}

interface AppShellProps {
  user: UserAccount;
  activePage: PageId;
  cartCount: number;
  backordersCount?: number;
  unreadNotifications: number;
  wsConnected: boolean;
  syncing: boolean;
  lastSyncedAt: string | null;
  sheetsConfig: SheetsSyncConfig | null;
  sheetsSyncing: boolean;
  serviceAccountConfigured?: boolean;
  serviceAccountMode?: 'service-account' | 'oauth' | 'gas';
  syncCounts: {
    products: number;
    customers: number;
    quotations: number;
    backorders?: number;
  };
  isDark: boolean;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onOpenSheetsModal: () => void;
  onManualSync: () => void | Promise<unknown>;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activePage,
  cartCount,
  backordersCount = 0,
  unreadNotifications,
  wsConnected,
  syncing,
  lastSyncedAt,
  sheetsConfig,
  sheetsSyncing,
  serviceAccountConfigured = false,
  serviceAccountMode,
  syncCounts,
  isDark,
  onNavigate,
  onToggleTheme,
  onOpenNotifications,
  onOpenSheetsModal,
  onManualSync,
  onLogout,
  children,
}) => {
  const { lang, t } = useLanguage();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [syncInfoOpen, setSyncInfoOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const syncDialogRef = useRef<HTMLDivElement | null>(null);
  const mobileMoreDialogRef = useRef<HTMLDivElement | null>(null);

  useBackHandler(mobileMoreOpen, () => setMobileMoreOpen(false));
  useBackHandler(syncInfoOpen, () => setSyncInfoOpen(false));

  useEffect(() => {
    if (!syncInfoOpen && !mobileMoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (!shouldHandleEscapeKey(e)) return;
      if (mobileMoreOpen && isTopmostDialog(mobileMoreDialogRef.current)) {
        e.preventDefault();
        e.stopPropagation();
        setMobileMoreOpen(false);
      } else if (syncInfoOpen && isTopmostDialog(syncDialogRef.current)) {
        e.preventDefault();
        e.stopPropagation();
        setSyncInfoOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [syncInfoOpen, mobileMoreOpen]);

  useEffect(() => {
    const onGlobalSearchKey = (e: KeyboardEvent) => {
      if (!shouldHandleGlobalSearchShortcut(e)) return;
      const focused = focusActiveSearchInput(document);
      if (focused) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onGlobalSearchKey);
    return () => window.removeEventListener('keydown', onGlobalSearchKey);
  }, []);

  const handleSidebarKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight') return;
    const buttons = Array.from(
      sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    );
    if (buttons.length === 0) return;
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      buttons[(idx + 1) % buttons.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const firstMain = document.querySelector<HTMLElement>(
        'main input:not(:disabled), main select:not(:disabled), main tr[tabindex="0"], main button:not(:disabled)'
      );
      firstMain?.focus();
    }
  };

  const canManageSync = user.role === 'Super Admin' || user.role === 'Admin';

  const syncDisplay = buildSyncStatusDisplay({
    lastSyncedAt,
    wsConnected,
    syncing,
    sheetsSyncing,
    sheetsConfig,
    counts: syncCounts,
    lang,
  });

  const navItems: NavItem[] = [
    {
      id: 'home',
      label: t('หน้าหลัก', 'Home'),
      shortLabel: t('หน้าหลัก', 'Home'),
      icon: <Home className="w-5 h-5" />,
    },
    {
      id: 'products',
      label: t('รายการสินค้า', 'Price List'),
      shortLabel: t('สินค้า', 'Products'),
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: 'quotation',
      label: t('ใบเสนอราคา', 'Quotation'),
      shortLabel: t('เสนอราคา', 'Quote'),
      icon: <FileText className="w-5 h-5" />,
      badge: cartCount > 0 ? cartCount : undefined,
    },
    {
      id: 'history',
      label: t('ประวัติใบเสนอราคา', 'Quotation History'),
      shortLabel: t('ประวัติ', 'History'),
      icon: <Clock className="w-5 h-5" />,
    },
    {
      id: 'customers',
      label: t('ฐานข้อมูลลูกค้า', 'Customers'),
      shortLabel: t('ลูกค้า', 'Customers'),
      icon: <Users className="w-5 h-5" />,
    },
    {
      id: 'backorders',
      label: t('รายการค้างส่ง', 'Backorders'),
      shortLabel: t('ค้างส่ง', 'Backorders'),
      icon: <Truck className="w-5 h-5" />,
      adminOrSuperAdminOnly: true,
    },
    {
      id: 'backorder-records',
      label: t('ข้อมูลค้างส่ง', 'Backorder Records'),
      shortLabel: t('ข้อมูลค้างส่ง', 'Records'),
      icon: <ClipboardList className="w-5 h-5" />,
      badge: backordersCount > 0 ? backordersCount : undefined,
      backorderViewOnly: true,
    },
    {
      id: 'users',
      label: t('จัดการผู้ใช้งาน', 'User Management'),
      shortLabel: t('ผู้ใช้', 'Users'),
      icon: <UserCog className="w-5 h-5" />,
      superAdminOnly: true,
    },
    {
      id: 'audit-log',
      label: t('ประวัติการแก้ไข', 'Audit Log'),
      shortLabel: t('ประวัติแก้ไข', 'Audit Log'),
      icon: <ShieldCheck className="w-5 h-5" />,
      adminOrSuperAdminOnly: true,
    },
  ];

  const visibleNavItems = navItems.filter(
    (item) =>
      (!item.superAdminOnly || user.role === 'Super Admin') &&
      (!item.adminOrSuperAdminOnly || canAccessBackorders(user.role) || (item.id === 'audit-log' && canViewAuditLogs(user.role))) &&
      (!item.backorderViewOnly || canViewBackorderRecords(user.role))
  );

  const activeTitle =
    activePage === 'guide'
      ? t('คู่มือและตัวอย่าง', 'Guide & Samples')
      : (visibleNavItems.find((n) => n.id === activePage) || visibleNavItems[0]).label;

  const handleMobileNavClick = (page: PageId) => {
    setMobileMoreOpen(false);
    onNavigate(page);
  };

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col md:flex-row bg-[#F4F6F9] dark:bg-[#0B111B] text-slate-900 dark:text-slate-100 transition-colors print:block print:h-auto print:w-auto print:overflow-visible print:bg-white">
      {/* Executive Corporate Navy Sidebar (Desktop & Tablet) */}
      <aside
        ref={sidebarRef}
        onKeyDown={handleSidebarKeyDown}
        className="hidden md:flex flex-col justify-between w-20 lg:w-64 shrink-0 bg-[#0F213A] dark:bg-[#0C1422] text-slate-100 border-r border-[#1B3456] dark:border-slate-800 h-full overflow-hidden print:hidden"
      >
        {/* Corporate Brand (Click to go Home) */}
        <button
          type="button"
          onClick={() => {
            setSyncInfoOpen(false);
            setMobileMoreOpen(false);
            onNavigate('home');
          }}
          title={t('กลับหน้าหลัก', 'Go to Home')}
          aria-label={t('ห.จ.ก.ศรีสองสกุลโลหะกิจ กลับหน้าหลัก', 'Srisongsakul Lohakit - Go to Home')}
          className="shrink-0 w-full min-h-[56px] py-2 px-4 flex items-center justify-center lg:justify-start gap-3 border-b border-white/10 hover:bg-white/5 active:bg-white/10 transition-colors cursor-pointer text-left"
        >
          <div className="w-10 h-10 rounded-full bg-[#18191B] ring-1 ring-amber-400/55 shadow-xs overflow-hidden shrink-0">
            <img
              src={resolvePublicAssetUrl('/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg', import.meta.env.BASE_URL)}
              alt="SSK โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ"
              className="w-full h-full object-cover scale-[1.14]"
            />
          </div>
          <div className="hidden lg:block min-w-0">
            <div className="text-[13px] font-bold text-white tracking-tight leading-tight truncate whitespace-nowrap">
              {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
            </div>
          </div>
        </button>

        {/* Navigation Links */}
        <nav
          aria-label={t('เมนูหลัก', 'Main navigation')}
          className="flex-1 min-h-0 p-2.5 lg:p-3 space-y-1 overflow-y-auto scroll-touch"
        >
          {visibleNavItems.map((item) => {
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center justify-center lg:justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-white/15 text-white border border-white/15 font-semibold'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="shrink-0 relative">
                    {item.icon}
                    {item.badge !== undefined && (
                      <span className="lg:hidden absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span className="hidden lg:inline truncate whitespace-nowrap">
                    {item.label}
                  </span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`hidden lg:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded text-[11px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/15 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="shrink-0 p-2.5 lg:p-3 border-t border-white/10 space-y-1.5">
          <div className="hidden lg:block px-2.5 py-2 rounded-lg bg-white/5 border border-white/10">
            <div className="text-xs font-semibold text-white truncate">
              {user.name}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            title={t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            aria-label={t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            aria-current={activePage === 'guide' ? 'page' : undefined}
            className={`w-full min-h-[40px] flex items-center justify-center lg:justify-start gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
              activePage === 'guide'
                ? 'bg-white/15 text-white border border-white/15 font-semibold'
                : 'text-slate-200 hover:bg-white/10 hover:text-white border border-transparent'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline whitespace-nowrap">
              {t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title={t('ออกจากระบบ', 'Sign Out')}
            aria-label={t('ออกจากระบบ', 'Sign Out')}
            className="w-full min-h-[40px] flex items-center justify-center lg:justify-start gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-200 hover:bg-rose-500/20 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline whitespace-nowrap">
              {t('ออกจากระบบ', 'Sign Out')}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden print:block print:h-auto print:overflow-visible">
        {/* Top Bar (Compact 52px Mobile / 56px Desktop Corporate Header) */}
        <header className="shrink-0 relative z-30 h-[52px] md:h-14 bg-white dark:bg-[#101826] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 print:hidden">
          {(syncing || sheetsSyncing) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-slate-200/60 dark:bg-slate-800/70"
            >
              <div className="h-full w-1/3 bg-[#16325C] dark:bg-sky-400 animate-sync-bar" />
            </div>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSyncInfoOpen(false);
                setMobileMoreOpen(false);
                onNavigate('home');
              }}
              aria-label={t('กลับหน้าหลัก', 'Go to Home')}
              title={t('กลับหน้าหลัก', 'Go to Home')}
              className="md:hidden w-8 h-8 rounded-full bg-[#18191B] ring-1 ring-amber-400/55 overflow-hidden shrink-0 cursor-pointer active:scale-95 transition-transform"
            >
              <img
                src={resolvePublicAssetUrl('/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg', import.meta.env.BASE_URL)}
                alt="SSK โลโก้"
                className="w-full h-full object-cover scale-[1.14]"
              />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop/Tablet Last Updated + Sync Info */}
            <div className="hidden sm:block relative">
              <button
                type="button"
                onClick={() => setSyncInfoOpen((prev) => !prev)}
                aria-expanded={syncInfoOpen}
                aria-label={t('ข้อมูลการซิงค์และเวลาอัปเดตล่าสุด', 'Sync status and last updated time')}
                className="min-h-[38px] inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <span className="whitespace-nowrap tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('อัปเดตล่าสุด : ', 'Last updated: ')}
                  </span>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {syncDisplay.timeLabel}
                  </strong>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            </div>

            <button
              type="button"
              onClick={onManualSync}
              aria-label={t('ซิงค์ข้อมูลล่าสุด', 'Sync latest data')}
              title={t('ซิงค์ข้อมูลล่าสุด', 'Sync latest data')}
              className="hidden sm:inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing || sheetsSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline whitespace-nowrap">{t('ซิงค์', 'Sync')}</span>
            </button>

            <PWAInstallButton variant="header" />

            <LanguageToggle compact />

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={t(
                `การแจ้งเตือน (${unreadNotifications} ใหม่)`,
                `Notifications (${unreadNotifications} unread)`
              )}
              className="relative min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                isDark
                  ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
                  : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode')
              }
              title={isDark ? t('โหมดสว่าง', 'Light Mode') : t('โหมดมืด', 'Dark Mode')}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-[#16325C]" />
              )}
              <span className="hidden lg:inline whitespace-nowrap">
                {isDark ? t('โหมดสว่าง', 'Light') : t('โหมดมืด', 'Dark')}
              </span>
            </button>
          </div>
        </header>

        {/* Sync Info Details Popover / Dialog */}
        {syncInfoOpen &&
          createPortal(
            <div
              ref={syncDialogRef}
              className="fixed inset-0 z-50 flex items-center sm:items-start justify-center sm:justify-end bg-slate-950/50 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-16 sm:pr-6 print:hidden"
              role="dialog"
              aria-modal="true"
              aria-label={t('ข้อมูลการซิงค์ล่าสุด', 'Latest sync details')}
            >
              <div
                className="fixed inset-0"
                onClick={() => setSyncInfoOpen(false)}
                aria-hidden="true"
              />
              <div className="relative z-10 w-full max-w-sm max-h-full overflow-hidden flex flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-xl shadow-2xl text-xs animate-modal-enter">
                <div className="shrink-0 px-4 pt-4 pb-2.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {t('ข้อมูลการซิงค์ระบบ', 'System Sync Information')}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 break-words">
                      {t('อัปเดตล่าสุด : ', 'Last updated: ')}
                      {syncDisplay.fullDateTimeLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSyncInfoOpen(false)}
                    aria-label={t('ปิดข้อมูลการซิงค์', 'Close sync information')}
                    className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch px-4 py-3 space-y-2.5 text-slate-700 dark:text-slate-300">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {t('สถานะการเชื่อมต่อ', 'Connection Status')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                      {wsConnected
                        ? t('เชื่อมต่อฐานข้อมูลปกติ', 'Connected')
                        : t('ออฟไลน์', 'Offline')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {t('แหล่งซิงค์ข้อมูล', 'Sync Source')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                      {syncDisplay.directionLabel}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {t('โหมดการซิงค์กลาง', 'Central Sync Mode')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                      {serviceAccountMode === 'gas'
                        ? t('Apps Script ซิงค์ตรง (ทุกสิทธิ์)', 'Apps Script Direct Sync (All Roles)')
                        : serviceAccountConfigured
                          ? t('การซิงค์กลางอัตโนมัติ (ทุกสิทธิ์)', 'Central Auto-Sync (All Roles)')
                          : t('ซิงค์ผ่านบัญชี Google ผู้ดูแล', 'Admin Google OAuth')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {t('ข้อมูลปัจจุบัน', 'Current Records')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                      {t(
                        `${syncCounts.products.toLocaleString('en-US')} สินค้า · ${syncCounts.customers} ลูกค้า · ${syncCounts.quotations} ใบเสนอราคา${canViewBackorderRecords(user.role) && typeof syncCounts.backorders === 'number' ? ` · ${syncCounts.backorders} ค้างส่ง` : ''}`,
                        `${syncCounts.products.toLocaleString('en-US')} Products · ${syncCounts.customers} Customers · ${syncCounts.quotations} Quotes${canViewBackorderRecords(user.role) && typeof syncCounts.backorders === 'number' ? ` · ${syncCounts.backorders} Backorders` : ''}`
                      )}
                    </span>
                  </div>
                  {sheetsConfig && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          {t('ไฟล์สเปรดชีต', 'Spreadsheet')}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 text-right min-w-0 break-words">
                          {sheetsConfig.spreadsheetTitle}
                        </span>
                      </div>
                      {sheetsConfig.lastSyncSummary && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed break-words">
                          {sheetsConfig.lastSyncSummary}
                        </p>
                      )}
                      {sheetsConfig.lastError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words">
                          {sheetsConfig.lastError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2">
                  {canManageSync ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSyncInfoOpen(false);
                        onOpenSheetsModal();
                      }}
                      className="text-xs font-semibold text-[#16325C] dark:text-sky-400 hover:underline"
                    >
                      {t('ตั้งค่าการซิงค์ภายนอก', 'External Sync Settings')}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onManualSync();
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{t('ซิงค์ตอนนี้', 'Sync Now')}</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* Page Content */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-5 flex flex-col min-w-0 min-h-0 overflow-hidden overscroll-y-contain print:block print:p-0 print:m-0 print:max-w-none print:h-auto print:overflow-visible">
          <PullToRefreshContainer
            onRefresh={onManualSync}
            isRefreshing={syncing || sheetsSyncing}
            className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible"
          >
            {/* Mobile Compact Sync Readout */}
            <div className="sm:hidden shrink-0 mb-2 flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-xs print:hidden">
              <button
                type="button"
                onClick={() => setSyncInfoOpen(true)}
                aria-label={t('ข้อมูลการซิงค์และเวลาอัปเดตล่าสุด', 'Sync status and last updated time')}
                className="text-left min-w-0 flex-1 min-h-[36px] flex flex-col justify-center text-slate-600 dark:text-slate-400"
              >
                <span className="tabular-nums truncate">
                  {t('อัปเดตล่าสุด : ', 'Last updated: ')}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {syncDisplay.timeLabel}
                  </strong>
                </span>
              </button>
              <button
                type="button"
                onClick={onManualSync}
                aria-label={t('ซิงค์ข้อมูลล่าสุด', 'Sync latest data')}
                className="shrink-0 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`w-4 h-4 ${syncing || sheetsSyncing ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div
              key={activePage}
              className="animate-page-enter flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible"
            >
              {children}
            </div>
          </PullToRefreshContainer>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (pinned flex child inside h-dvh shell) */}
      <nav
        aria-label={t('แถบนำทางมือถือ', 'Mobile navigation')}
        className="md:hidden shrink-0 relative z-30 min-h-[54px] bg-white/95 dark:bg-[#101826]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] print:hidden"
      >
        <button
          type="button"
          onClick={() => handleMobileNavClick('home')}
          className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activePage === 'home'
              ? 'text-[#16325C] dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>{t('หน้าหลัก', 'Home')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavClick('products')}
          className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activePage === 'products'
              ? 'text-[#16325C] dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Package className="w-5 h-5" />
          <span>{t('สินค้า', 'Products')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavClick('quotation')}
          className={`relative min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activePage === 'quotation'
              ? 'text-[#16325C] dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <FileText className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded bg-amber-500 text-slate-950 text-[9px] font-bold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </div>
          <span>{t('เสนอราคา', 'Quote')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavClick('history')}
          className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activePage === 'history'
              ? 'text-[#16325C] dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span>{t('ประวัติ', 'History')}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            ['customers', 'backorders', 'backorder-records', 'users', 'audit-log', 'guide'].includes(activePage)
              ? 'text-[#16325C] dark:text-sky-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>{t('เพิ่มเติม', 'More')}</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMoreOpen &&
        createPortal(
          <div
            ref={mobileMoreDialogRef}
            className="md:hidden fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={t('เมนูเพิ่มเติม', 'More options')}
          >
            <div
              className="fixed inset-0"
              onClick={() => setMobileMoreOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-h-[85dvh] overflow-y-auto overflow-x-hidden scroll-touch bg-white dark:bg-[#101826] rounded-t-2xl border-t border-slate-200 dark:border-slate-800 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3">
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {user.name}
                </div>
                <div className="text-xs text-[#16325C] dark:text-sky-400 font-semibold">
                  {t('อัปเดตล่าสุด', 'Last updated')} {syncDisplay.timeLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label={t('ปิดเมนู', 'Close menu')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => handleMobileNavClick('customers')}
                className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
              >
                <Users className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                <span>{t('ฐานข้อมูลลูกค้า', 'Customers')}</span>
              </button>

              {canAccessBackorders(user.role) && (
                <button
                  type="button"
                  onClick={() => handleMobileNavClick('backorders')}
                  className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
                >
                  <Truck className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                  <span>{t('รายการค้างส่ง', 'Backorders')}</span>
                </button>
              )}

              {canViewBackorderRecords(user.role) && (
                <button
                  type="button"
                  onClick={() => handleMobileNavClick('backorder-records')}
                  className="min-h-[46px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
                >
                  <span className="flex items-center gap-3">
                    <ClipboardList className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                    <span>{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                  </span>
                  {backordersCount > 0 && (
                    <span className="min-w-[22px] h-5 px-1.5 rounded bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center tabular-nums">
                      {backordersCount}
                    </span>
                  )}
                </button>
              )}

              {user.role === 'Super Admin' && (
                <button
                  type="button"
                  onClick={() => handleMobileNavClick('users')}
                  className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
                >
                  <UserCog className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                  <span>{t('จัดการผู้ใช้งาน', 'User Management')}</span>
                </button>
              )}

              {canViewAuditLogs(user.role) && (
                <button
                  type="button"
                  onClick={() => handleMobileNavClick('audit-log')}
                  className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
                >
                  <ShieldCheck className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                  <span>{t('ประวัติการแก้ไข', 'Audit Log')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onManualSync();
                }}
                className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
              >
                <RefreshCw className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                <span>{t('ซิงค์ข้อมูลล่าสุด', 'Sync Latest Data')}</span>
              </button>

              <PWAInstallButton
                variant="menu-item"
                onActionTaken={() => setMobileMoreOpen(false)}
              />

              <button
                type="button"
                onClick={() => handleMobileNavClick('guide')}
                className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100"
              >
                <BookOpen className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
                <span>{t('คู่มือและตัวอย่าง', 'Guide & Samples')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onLogout();
                }}
                className="min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400"
              >
                <LogOut className="w-5 h-5" />
                <span>{t('ออกจากระบบ', 'Sign Out')}</span>
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
