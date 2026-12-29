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
import { canAssignCustomerOwners } from '../shared/ownershipRules';
import { resolvePublicAssetUrl } from '../shared/gasRemoteHelpers';
import { buildSyncStatusDisplay } from '../shared/syncDisplay';
import {
  focusActiveSearchInput,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldHandleGlobalSearchShortcut,
} from '../shared/keyboardNav';
import type { PageId, Product, SheetsSyncConfig, UserAccount } from '../shared/types';
import { CommandPaletteModal } from './CommandPaletteModal';
import { LanguageToggle } from './LanguageToggle';
import { ProductSpotlight } from './ProductSpotlight';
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
  products?: Product[];
  isDark: boolean;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onOpenSheetsModal: () => void;
  onManualSync: () => void | Promise<unknown>;
  onLogout: () => void;
  deadLetterCount?: number;
  onRetryDeadLetters?: () => void | Promise<unknown>;
  children: React.ReactNode;
}

const AppShellComponent: React.FC<AppShellProps> = ({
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
  products = [],
  isDark,
  onNavigate,
  onToggleTheme,
  onOpenNotifications,
  onOpenSheetsModal,
  onManualSync,
  onLogout,
  deadLetterCount = 0,
  onRetryDeadLetters,
  children,
}) => {
  const { lang, t } = useLanguage();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [syncInfoOpen, setSyncInfoOpen] = useState(false);
  const [productSpotlightOpen, setProductSpotlightOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarFocused, setSidebarFocused] = useState(false);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const navBtnRefs = useRef<Partial<Record<PageId, HTMLButtonElement | null>>>({});
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const spotlightTargetIdRef = useRef<PageId | null>(null);
  const spotlightVisibleRef = useRef(false);
  const spotlightSnapTimerRef = useRef<number | null>(null);
  const spotlightResizeTimerRef = useRef<number | null>(null);
  const sidebarCloseTimerRef = useRef<number | null>(null);
  const syncDialogRef = useRef<HTMLDivElement | null>(null);
  const mobileMoreDialogRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const mobileBackdropRef = useRef<HTMLDivElement | null>(null);
  const sheetDragRef = useRef<{
    active: boolean;
    startY: number;
    startX: number;
    startTime: number;
    currentY: number;
    isDragging: boolean;
    fromHandle: boolean;
    pointerId: number | null;
  }>({
    active: false,
    startY: 0,
    startX: 0,
    startTime: 0,
    currentY: 0,
    isDragging: false,
    fromHandle: false,
    pointerId: null,
  });
  const sheetClosingTimerRef = useRef<number | null>(null);

  const isSidebarExpanded = sidebarHovered || sidebarFocused;

  useEffect(() => {
    return () => {
      if (sidebarCloseTimerRef.current !== null) {
        window.clearTimeout(sidebarCloseTimerRef.current);
      }
      if (sheetClosingTimerRef.current !== null) {
        window.clearTimeout(sheetClosingTimerRef.current);
      }
      if (spotlightSnapTimerRef.current !== null) {
        window.clearTimeout(spotlightSnapTimerRef.current);
      }
      if (spotlightResizeTimerRef.current !== null) {
        window.clearTimeout(spotlightResizeTimerRef.current);
      }
    };
  }, []);

  const markSpotlightResizing = () => {
    const ring = spotlightRef.current;
    if (!ring) return;
    ring.setAttribute('data-resizing', 'true');
    if (spotlightResizeTimerRef.current !== null) {
      window.clearTimeout(spotlightResizeTimerRef.current);
    }
    spotlightResizeTimerRef.current = window.setTimeout(() => {
      ring.removeAttribute('data-resizing');
      spotlightResizeTimerRef.current = null;
    }, 120);
  };

  const syncSpotlightToTarget = (
    id: PageId | null,
    allowSnap = false,
    isResizing = false
  ) => {
    const ring = spotlightRef.current;
    if (!ring) return;
    if (!id) {
      spotlightVisibleRef.current = false;
      ring.style.opacity = '0';
      return;
    }
    const btn = navBtnRefs.current[id];
    if (!btn) {
      spotlightVisibleRef.current = false;
      ring.style.opacity = '0';
      return;
    }
    const shouldSnap = allowSnap && !spotlightVisibleRef.current;
    if (shouldSnap) {
      ring.setAttribute('data-snap', 'true');
    } else {
      ring.removeAttribute('data-snap');
    }
    if (isResizing) {
      markSpotlightResizing();
    }
    ring.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
    ring.style.width = `${btn.offsetWidth}px`;
    ring.style.height = `${btn.offsetHeight}px`;
    if (shouldSnap) {
      // Force layout before enabling opacity fade + subsequent slides
      void ring.offsetWidth;
      if (spotlightSnapTimerRef.current !== null) {
        window.clearTimeout(spotlightSnapTimerRef.current);
      }
      spotlightSnapTimerRef.current = window.setTimeout(() => {
        ring.removeAttribute('data-snap');
        spotlightSnapTimerRef.current = null;
      }, 30);
    }
    spotlightVisibleRef.current = true;
    ring.style.opacity = '1';
  };

  // Keep Spotlight ring aligned while sidebar expands/collapses or nav resizes
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (spotlightTargetIdRef.current && spotlightVisibleRef.current) {
        syncSpotlightToTarget(spotlightTargetIdRef.current, false, true);
      }
    });
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!spotlightTargetIdRef.current || !spotlightVisibleRef.current) return;
    let rafId = 0;
    const start = performance.now();
    const tick = () => {
      if (spotlightTargetIdRef.current && spotlightVisibleRef.current) {
        syncSpotlightToTarget(spotlightTargetIdRef.current, false, true);
      }
      if (performance.now() - start < 360) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isSidebarExpanded]);

  useEffect(() => {
    if (!mobileMoreOpen) {
      if (sheetClosingTimerRef.current !== null) {
        window.clearTimeout(sheetClosingTimerRef.current);
        sheetClosingTimerRef.current = null;
      }
      sheetDragRef.current.active = false;
      sheetDragRef.current.isDragging = false;
      sheetDragRef.current.currentY = 0;
      sheetDragRef.current.pointerId = null;
      return;
    }
    const sheet = mobileSheetRef.current;
    const backdrop = mobileBackdropRef.current;
    if (sheet) {
      sheet.style.transition = '';
      sheet.style.transform = '';
    }
    if (backdrop) {
      backdrop.style.transition = '';
      backdrop.style.opacity = '';
    }
  }, [mobileMoreOpen]);

  const applySheetDragOffset = (offsetY: number) => {
    const sheet = mobileSheetRef.current;
    const backdrop = mobileBackdropRef.current;
    const clamped = Math.max(0, offsetY);
    if (sheet) {
      sheet.style.animation = 'none';
      sheet.style.transition = 'none';
      sheet.style.transform = `translate3d(0, ${clamped}px, 0)`;
    }
    if (backdrop) {
      backdrop.style.animation = 'none';
      backdrop.style.transition = 'none';
      const height = sheet?.offsetHeight || 420;
      const progress = Math.min(1, clamped / height);
      backdrop.style.opacity = String(Math.max(0, 1 - progress * 0.9));
    }
  };

  const resetSheetPosition = () => {
    const sheet = mobileSheetRef.current;
    const backdrop = mobileBackdropRef.current;
    if (sheet) {
      sheet.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      sheet.style.transform = 'translate3d(0, 0, 0)';
    }
    if (backdrop) {
      backdrop.style.transition = 'opacity 220ms ease';
      backdrop.style.opacity = '1';
    }
  };

  const dismissSheetAnimated = () => {
    const sheet = mobileSheetRef.current;
    const backdrop = mobileBackdropRef.current;
    if (sheetClosingTimerRef.current !== null) return;
    if (sheet) {
      sheet.style.transition = 'transform 200ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transform = 'translate3d(0, 100%, 0)';
    }
    if (backdrop) {
      backdrop.style.transition = 'opacity 200ms ease';
      backdrop.style.opacity = '0';
    }
    sheetClosingTimerRef.current = window.setTimeout(() => {
      sheetClosingTimerRef.current = null;
      setMobileMoreOpen(false);
    }, 200);
  };

  const beginSheetDrag = (clientX: number, clientY: number, fromHandle: boolean, pointerId: number | null) => {
    if (sheetClosingTimerRef.current !== null) return;
    const sheet = mobileSheetRef.current;
    if (!fromHandle && sheet && sheet.scrollTop > 2) return;
    sheetDragRef.current = {
      active: true,
      startX: clientX,
      startY: clientY,
      startTime: performance.now(),
      currentY: 0,
      isDragging: fromHandle,
      fromHandle,
      pointerId,
    };
  };

  const moveSheetDrag = (clientX: number, clientY: number, onPreventScroll?: () => void) => {
    const st = sheetDragRef.current;
    if (!st.active) return;
    const deltaY = clientY - st.startY;
    const deltaX = clientX - st.startX;

    if (!st.isDragging) {
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 6) {
        st.active = false;
        return;
      }
      if (deltaY < -6) {
        st.active = false;
        return;
      }
      const sheet = mobileSheetRef.current;
      if (deltaY > 6 && (!sheet || sheet.scrollTop <= 2)) {
        st.isDragging = true;
      } else {
        return;
      }
    }

    if (deltaY > 0) {
      onPreventScroll?.();
      st.currentY = deltaY;
      applySheetDragOffset(deltaY);
    } else {
      st.currentY = 0;
      applySheetDragOffset(0);
    }
  };

  const endSheetDrag = () => {
    const st = sheetDragRef.current;
    if (!st.active) return;
    const elapsed = Math.max(1, performance.now() - st.startTime);
    const velocity = st.currentY / elapsed;
    const shouldClose = st.isDragging && (st.currentY > 90 || (st.currentY > 36 && velocity > 0.45));
    st.active = false;
    st.isDragging = false;
    st.pointerId = null;

    if (shouldClose) {
      dismissSheetAnimated();
    } else if (st.currentY > 0) {
      resetSheetPosition();
    }
    st.currentY = 0;
  };

  const handleSheetTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;
    const fromHandle = Boolean(target?.closest('[data-sheet-handle="true"]'));
    const touch = e.touches[0];
    beginSheetDrag(touch.clientX, touch.clientY, fromHandle, null);
  };

  const handleSheetTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    moveSheetDrag(touch.clientX, touch.clientY);
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;
    const fromHandle = Boolean(target?.closest('[data-sheet-handle="true"]'));
    if (!fromHandle) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    beginSheetDrag(e.clientX, e.clientY, true, e.pointerId);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || sheetDragRef.current.pointerId !== e.pointerId) return;
    moveSheetDrag(e.clientX, e.clientY, () => e.preventDefault());
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || sheetDragRef.current.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    endSheetDrag();
  };

  const handleSidebarMouseEnter = () => {
    if (sidebarCloseTimerRef.current !== null) {
      window.clearTimeout(sidebarCloseTimerRef.current);
      sidebarCloseTimerRef.current = null;
    }
    setSidebarHovered(true);
  };

  const handleSidebarMouseLeave = () => {
    if (sidebarCloseTimerRef.current !== null) {
      window.clearTimeout(sidebarCloseTimerRef.current);
    }
    sidebarCloseTimerRef.current = window.setTimeout(() => {
      setSidebarHovered(false);
      sidebarCloseTimerRef.current = null;
    }, 140);
  };

  const handleSidebarFocusCapture = (e: React.FocusEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    try {
      if (target.matches(':focus-visible')) {
        setSidebarFocused(true);
      }
    } catch {
      setSidebarFocused(true);
    }
  };

  const handleSidebarBlurCapture = (e: React.FocusEvent<HTMLElement>) => {
    const next = e.relatedTarget as Node | null;
    if (!e.currentTarget.contains(next)) {
      setSidebarFocused(false);
    }
  };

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
      label: t('ประวัติ', 'History'),
      shortLabel: t('ประวัติ', 'History'),
      icon: <ShieldCheck className="w-5 h-5" />,
    },
  ];

  const visibleNavItems = navItems.filter(
    (item) =>
      (!item.superAdminOnly || user.role === 'Super Admin') &&
      (!item.adminOrSuperAdminOnly || canAccessBackorders(user.role)) &&
      (!item.backorderViewOnly || canViewBackorderRecords(user.role)) &&
      (item.id !== 'audit-log' || canViewAuditLogs(user.role))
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
    <div className="app-shell-viewport w-full overflow-hidden flex flex-col md:flex-row macos-canvas text-[var(--macos-text)] transition-colors print:block print:h-auto print:w-auto print:overflow-visible print:bg-white print:bg-none">
      {/* Global Product Spotlight Search (Ctrl+Space or '/') */}
      <ProductSpotlight
        open={productSpotlightOpen}
        onOpenChange={setProductSpotlightOpen}
        products={products}
        userRole={user.role}
      />

      {/* Quick Command Palette (preserves Ctrl+K / Cmd+K without MacMenuBar) */}
      <CommandPaletteModal
        activePage={activePage}
        navItems={visibleNavItems}
        isDark={isDark}
        syncing={syncing || sheetsSyncing}
        onNavigate={onNavigate}
        onToggleTheme={onToggleTheme}
        onManualSync={onManualSync}
        onOpenSyncInfo={() => setSyncInfoOpen(true)}
      />

      {/* macOS 27 Floating Liquid Glass Sidebar (Desktop auto-hide rail + expand-on-hover, Tablet slim rail) */}
      <div
        aria-hidden="true"
        className="hidden lg:block w-[calc(78px+var(--safe-area-left))] shrink-0 print:hidden"
      />
      <aside
        ref={sidebarRef}
        data-expanded={isSidebarExpanded ? 'true' : 'false'}
        onMouseEnter={handleSidebarMouseEnter}
        onMouseLeave={handleSidebarMouseLeave}
        onFocusCapture={handleSidebarFocusCapture}
        onBlurCapture={handleSidebarBlurCapture}
        onKeyDown={handleSidebarKeyDown}
        className={`hidden md:flex flex-col justify-between w-20 shrink-0 macos-sidebar macos-sidebar-rail text-[var(--macos-text)] md:border md:border-[var(--macos-hairline)] h-full md:h-auto md:mt-[max(0.625rem,var(--safe-area-top))] md:mb-[max(0.625rem,var(--safe-area-bottom))] md:ml-[max(0.625rem,var(--safe-area-left))] md:rounded-[22px] overflow-hidden lg:fixed lg:top-[max(0.625rem,var(--safe-area-top))] lg:bottom-[max(0.625rem,var(--safe-area-bottom))] lg:left-[max(0.625rem,var(--safe-area-left))] lg:m-0 lg:z-40 print:hidden ${
          isSidebarExpanded
            ? 'lg:w-[252px] macos-sidebar-expanded'
            : 'lg:w-[68px]'
        }`}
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
          className="shrink-0 w-full min-h-[60px] py-2.5 px-4 lg:px-0 flex items-center justify-center lg:justify-start border-b border-[var(--macos-hairline-subtle)] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:bg-black/[0.06] dark:active:bg-white/[0.08] transition-colors cursor-pointer text-left overflow-hidden"
        >
          <span className="lg:w-[66px] shrink-0 flex items-center justify-center">
            <span className="w-9 h-9 rounded-full bg-[#18191B] ring-1 ring-black/15 dark:ring-white/20 shadow-[0_2px_8px_rgba(0,0,0,0.16)] overflow-hidden shrink-0 block">
              <img
                src={resolvePublicAssetUrl('/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg', import.meta.env.BASE_URL)}
                alt="SSK โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ"
                className="w-full h-full object-cover scale-[1.14]"
              />
            </span>
          </span>
          <span
            className={`hidden lg:block min-w-0 pr-3 transition-opacity duration-200 ${
              isSidebarExpanded
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <span className="block text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-[-0.015em] leading-tight truncate whitespace-nowrap">
              {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
            </span>
          </span>
        </button>

        {/* Navigation Links */}
        <nav
          ref={navRef}
          aria-label={t('เมนูหลัก', 'Main navigation')}
          onPointerLeave={(e) => {
            if (e.pointerType === 'touch') return;
            const activeEl = document.activeElement as HTMLElement | null;
            if (activeEl && navRef.current?.contains(activeEl)) {
              try {
                if (activeEl.matches(':focus-visible')) {
                  const focusedId = activeEl.getAttribute('data-nav-id') as PageId | null;
                  if (focusedId) {
                    spotlightTargetIdRef.current = focusedId;
                    syncSpotlightToTarget(focusedId, false);
                    return;
                  }
                }
              } catch {
                // ignore unsupported selector
              }
            }
            spotlightTargetIdRef.current = null;
            syncSpotlightToTarget(null, false);
          }}
          onBlurCapture={(e) => {
            const next = e.relatedTarget as Node | null;
            if (!e.currentTarget.contains(next)) {
              spotlightTargetIdRef.current = null;
              syncSpotlightToTarget(null, false);
            }
          }}
          className="relative flex-1 min-h-0 p-2.5 lg:px-2 lg:py-3 space-y-1 overflow-y-auto overflow-x-hidden scroll-touch"
        >
          <div
            ref={spotlightRef}
            data-spotlight-ring="true"
            aria-hidden="true"
            className="macos-sidebar-spotlight"
          />
          {visibleNavItems.map((item) => {
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  navBtnRefs.current[item.id] = el;
                }}
                data-nav-id={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'touch') return;
                  spotlightTargetIdRef.current = item.id;
                  syncSpotlightToTarget(item.id, true);
                }}
                onFocus={(e) => {
                  try {
                    if (!e.currentTarget.matches(':focus-visible')) return;
                  } catch {
                    // allow focus fallback
                  }
                  spotlightTargetIdRef.current = item.id;
                  syncSpotlightToTarget(item.id, true);
                }}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative z-[1] w-full min-h-[44px] lg:min-h-[40px] flex items-center justify-center lg:justify-between px-3 lg:px-0 py-2 rounded-[12px] text-[13.5px] font-medium transition-all duration-150 overflow-hidden cursor-pointer ${
                  isActive
                    ? 'macos-nav-active font-semibold'
                    : 'text-[#1D1D1F]/85 dark:text-[#F5F5F7]/80 hover:bg-black/[0.045] dark:hover:bg-white/[0.075] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <span className="flex items-center min-w-0">
                  <span className="shrink-0 relative lg:w-[47px] flex items-center justify-center">
                    {item.icon}
                    {item.badge !== undefined && (
                      <span
                        className={`absolute -top-1.5 -right-2 lg:top-[-5px] lg:right-[6px] min-w-[16px] h-4 px-1 rounded-full text-[10px] font-semibold flex items-center justify-center tabular-nums transition-opacity duration-150 ${
                          isSidebarExpanded ? 'lg:opacity-0 lg:pointer-events-none' : 'lg:opacity-100'
                        } ${
                          isActive
                            ? 'bg-white text-[#007AFF] dark:text-[#0A84FF]'
                            : 'bg-[#007AFF] dark:bg-[#0A84FF] text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span
                    className={`hidden lg:inline truncate whitespace-nowrap transition-opacity duration-200 ${
                      isSidebarExpanded
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    {item.label}
                  </span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`hidden lg:inline-flex items-center justify-center shrink-0 mr-2.5 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums transition-opacity duration-200 ${
                      isSidebarExpanded
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    } ${
                      isActive
                        ? 'bg-white/25 text-white'
                        : 'bg-black/[0.08] dark:bg-white/[0.12] text-[#1D1D1F] dark:text-[#F5F5F7]'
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
        <div className="shrink-0 p-2.5 lg:px-2 lg:py-3 border-t border-[var(--macos-hairline-subtle)] space-y-1 overflow-hidden">
          <div
            className={`hidden lg:block px-3 rounded-[12px] bg-black/[0.035] dark:bg-white/[0.06] border overflow-hidden transition-[opacity,max-height,padding,margin,border-color] duration-200 ${
              isSidebarExpanded
                ? 'opacity-100 max-h-20 py-2 mb-1 border-[var(--macos-hairline-subtle)]'
                : 'opacity-0 max-h-0 py-0 mb-0 border-transparent pointer-events-none'
            }`}
          >
            <div className="w-[210px] text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] leading-snug break-words">
              {user.name?.trim() || user.username}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            title={t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            aria-label={t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            aria-current={activePage === 'guide' ? 'page' : undefined}
            className={`w-full min-h-[44px] lg:min-h-[38px] flex items-center justify-center lg:justify-start px-3 lg:px-0 py-2 rounded-[12px] text-xs font-medium transition-all duration-150 overflow-hidden cursor-pointer ${
              activePage === 'guide'
                ? 'macos-nav-active font-semibold'
                : 'text-[#48484A] dark:text-[#98989D] hover:bg-black/[0.045] dark:hover:bg-white/[0.075] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <span className="shrink-0 lg:w-[50px] flex items-center justify-center">
              <BookOpen className="w-4 h-4 shrink-0" />
            </span>
            <span
              className={`hidden lg:inline whitespace-nowrap pr-3 transition-opacity duration-200 ${
                isSidebarExpanded
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {t('คู่มือและตัวอย่าง', 'Guide & Samples')}
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title={t('ออกจากระบบ', 'Sign Out')}
            aria-label={t('ออกจากระบบ', 'Sign Out')}
            className="w-full min-h-[44px] lg:min-h-[38px] flex items-center justify-center lg:justify-start px-3 lg:px-0 py-2 rounded-[12px] text-xs font-medium text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.09] dark:hover:bg-[#FF453A]/[0.15] transition-colors overflow-hidden cursor-pointer"
          >
            <span className="shrink-0 lg:w-[50px] flex items-center justify-center">
              <LogOut className="w-4 h-4 shrink-0" />
            </span>
            <span
              className={`hidden lg:inline whitespace-nowrap pr-3 transition-opacity duration-200 ${
                isSidebarExpanded
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {t('ออกจากระบบ', 'Sign Out')}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden print:block print:h-auto print:overflow-visible">
        {/* Top Bar (Edge-to-edge on mobile below Notch/Dynamic Island, floating glass toolbar on md+) */}
        <header className="shrink-0 relative z-30 w-full md:w-auto pt-[var(--header-safe-top)] md:pt-0 pl-[max(0.75rem,var(--safe-area-left))] sm:pl-[max(1.25rem,var(--safe-area-left))] md:pl-5 pr-[max(0.75rem,var(--safe-area-right))] sm:pr-[max(1.25rem,var(--safe-area-right))] md:pr-5 macos-chrome-bar border-b border-[var(--macos-hairline)] md:border md:ml-3 md:mr-[max(0.75rem,var(--safe-area-right))] lg:ml-4 lg:mr-[max(1rem,var(--safe-area-right))] md:mt-[max(0.625rem,var(--safe-area-top))] md:rounded-[18px] print:hidden">
          {(syncing || sheetsSyncing) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-black/[0.06] dark:bg-white/[0.08]"
            >
              <div className="h-full w-1/3 bg-[#007AFF] dark:bg-[#0A84FF] animate-sync-bar" />
            </div>
          )}
          <div className="h-[52px] md:h-[54px] flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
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
                className="md:hidden w-9 h-9 rounded-full bg-[#18191B] ring-1 ring-black/15 dark:ring-white/15 overflow-hidden shrink-0 cursor-pointer active:scale-95 transition-transform"
              >
                <img
                  src={resolvePublicAssetUrl('/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg', import.meta.env.BASE_URL)}
                  alt="SSK โลโก้"
                  className="w-full h-full object-cover scale-[1.14]"
                />
              </button>
              <div className="min-w-0 flex flex-col">
                <h1 className="text-[14.5px] sm:text-[17px] font-semibold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate leading-tight">
                  {activeTitle}
                </h1>
                <button
                  type="button"
                  onClick={() => setSyncInfoOpen(true)}
                  aria-label={t('ข้อมูลการซิงค์และเวลาอัปเดตล่าสุด', 'Sync status and last updated time')}
                  className="sm:hidden min-h-[28px] -my-1 flex items-center text-left text-[10.5px] text-[var(--macos-text-secondary)] tabular-nums leading-tight truncate cursor-pointer"
                >
                  {t('อัปเดต ', 'Updated ')}
                  {syncDisplay.timeLabel}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Desktop/Tablet Last Updated + Sync Info */}
              <div className="hidden sm:block relative">
                <button
                  type="button"
                  onClick={() => setSyncInfoOpen((prev) => !prev)}
                  aria-expanded={syncInfoOpen}
                  aria-label={t('ข้อมูลการซิงค์และเวลาอัปเดตล่าสุด', 'Sync status and last updated time')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-[9px] text-xs text-[var(--macos-text-secondary)] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition-colors"
                >
                  <span className="whitespace-nowrap tabular-nums">
                    <span className="text-[var(--macos-text-secondary)]">
                      {t('อัปเดตล่าสุด : ', 'Last updated: ')}
                    </span>
                    <strong className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {syncDisplay.timeLabel}
                    </strong>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--macos-text-secondary)] shrink-0" />
                </button>
              </div>

              <button
                type="button"
                onClick={onManualSync}
                aria-label={t('ซิงค์ข้อมูลล่าสุด', 'Sync latest data')}
                title={t('ซิงค์ข้อมูลล่าสุด', 'Sync latest data')}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 px-2 sm:px-2.5 lg:px-3 py-1.5 rounded-full macos-glass-btn text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] transition-all cursor-pointer"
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
                className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full macos-glass-btn text-[#1D1D1F] dark:text-[#F5F5F7] transition-all cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums shadow-xs">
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
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 lg:px-3 py-1.5 rounded-full macos-glass-btn text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] transition-all cursor-pointer"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[#FFD60A]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#007AFF]" />
                )}
                <span className="hidden lg:inline whitespace-nowrap">
                  {isDark ? t('โหมดสว่าง', 'Light') : t('โหมดมืด', 'Dark')}
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* Sync Info Details Popover / Dialog */}
        {syncInfoOpen &&
          createPortal(
            <div
              ref={syncDialogRef}
              className="fixed inset-0 z-50 flex items-center sm:items-start justify-center sm:justify-end bg-black/32 dark:bg-black/50 backdrop-blur-xs p-3 pt-[max(0.75rem,var(--safe-area-top))] pb-[max(0.75rem,var(--safe-area-bottom))] pl-[max(0.75rem,var(--safe-area-left))] pr-[max(0.75rem,var(--safe-area-right))] sm:pt-[max(4rem,calc(3.25rem+var(--safe-area-top)))] sm:pr-[max(1.5rem,var(--safe-area-right))] print:hidden animate-backdrop-enter"
              role="dialog"
              aria-modal="true"
              aria-label={t('ข้อมูลการซิงค์ล่าสุด', 'Latest sync details')}
            >
              <div
                className="fixed inset-0"
                onClick={() => setSyncInfoOpen(false)}
                aria-hidden="true"
              />
              <div className="relative z-10 w-full max-w-sm max-h-full overflow-hidden flex flex-col macos-sheet text-xs animate-modal-enter">
                <div className="shrink-0 px-4 pt-4 pb-2.5 border-b border-[var(--macos-hairline)] flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                      {t('ข้อมูลการซิงค์ระบบ', 'System Sync Information')}
                    </h3>
                    <p className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums mt-0.5 break-words">
                      {t('อัปเดตล่าสุด : ', 'Last updated: ')}
                      {syncDisplay.fullDateTimeLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSyncInfoOpen(false)}
                    aria-label={t('ปิดข้อมูลการซิงค์', 'Close sync information')}
                    className="macos-modal-close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-3.5 space-y-2.5 text-[#1D1D1F] dark:text-[#F5F5F7]">
                  <div className="rounded-2xl border border-[var(--macos-hairline)] bg-white/55 dark:bg-white/[0.045] backdrop-blur-md divide-y divide-[var(--macos-hairline-subtle)] px-3">
                    <div className="py-2.5 flex items-start justify-between gap-3">
                      <span className="text-[var(--macos-text-secondary)] shrink-0">
                        {t('สถานะการเชื่อมต่อ', 'Connection Status')}
                      </span>
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right min-w-0 break-words">
                        {wsConnected
                          ? t('เชื่อมต่อฐานข้อมูลปกติ', 'Connected')
                          : t('ออฟไลน์', 'Offline')}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-start justify-between gap-3">
                      <span className="text-[var(--macos-text-secondary)] shrink-0">
                        {t('แหล่งซิงค์ข้อมูล', 'Sync Source')}
                      </span>
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right min-w-0 break-words">
                        {syncDisplay.directionLabel}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-start justify-between gap-3">
                      <span className="text-[var(--macos-text-secondary)] shrink-0">
                        {t('โหมดการซิงค์กลาง', 'Central Sync Mode')}
                      </span>
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right min-w-0 break-words">
                        {serviceAccountMode === 'gas'
                          ? t('Apps Script ซิงค์ตรง (ทุกสิทธิ์)', 'Apps Script Direct Sync (All Roles)')
                          : serviceAccountConfigured
                            ? t('การซิงค์กลางอัตโนมัติ (ทุกสิทธิ์)', 'Central Auto-Sync (All Roles)')
                            : t('ซิงค์ผ่านบัญชี Google ผู้ดูแล', 'Admin Google OAuth')}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-start justify-between gap-3 tabular-nums">
                      <span className="text-[var(--macos-text-secondary)] shrink-0">
                        {t('ข้อมูลปัจจุบัน', 'Current Records')}
                      </span>
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right min-w-0 break-words">
                        {t(
                          `${syncCounts.products.toLocaleString('en-US')} สินค้า · ${syncCounts.customers} ลูกค้า · ${syncCounts.quotations} ใบเสนอราคา${canViewBackorderRecords(user.role) && typeof syncCounts.backorders === 'number' ? ` · ${syncCounts.backorders} ค้างส่ง` : ''}`,
                          `${syncCounts.products.toLocaleString('en-US')} Products · ${syncCounts.customers} Customers · ${syncCounts.quotations} Quotes${canViewBackorderRecords(user.role) && typeof syncCounts.backorders === 'number' ? ` · ${syncCounts.backorders} Backorders` : ''}`
                        )}
                      </span>
                    </div>
                  </div>
                  {sheetsConfig && (
                    <div className="rounded-2xl border border-[var(--macos-hairline)] bg-white/55 dark:bg-white/[0.045] backdrop-blur-md p-3 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-[var(--macos-text-secondary)] shrink-0">
                          {t('ไฟล์สเปรดชีต', 'Spreadsheet')}
                        </span>
                        <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right min-w-0 break-words">
                          {sheetsConfig.spreadsheetTitle}
                        </span>
                      </div>
                      {sheetsConfig.lastSyncSummary && (
                        <p className="text-[11px] text-[var(--macos-text-secondary)] leading-relaxed break-words">
                          {sheetsConfig.lastSyncSummary}
                        </p>
                      )}
                      {sheetsConfig.lastError && (
                        <p className="text-[11px] text-[#FF3B30] dark:text-[#FF453A] break-words">
                          {sheetsConfig.lastError}
                        </p>
                      )}
                    </div>
                  )}
                  {deadLetterCount > 0 && canAssignCustomerOwners(user.role) && (
                    <div className="rounded-2xl border border-[#FF9500]/40 bg-[#FF9500]/[0.1] dark:bg-[#FF9F0A]/[0.14] p-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#9A4E00] dark:text-[#FFD60A] break-words">
                        {t(
                          `มีรายการรอซิงค์ไป Sheets ไม่สำเร็จ ${deadLetterCount} รายการ`,
                          `${deadLetterCount} failed sync item(s) queued`
                        )}
                      </span>
                      {onRetryDeadLetters && (
                        <button
                          type="button"
                          onClick={() => void onRetryDeadLetters()}
                          className="shrink-0 min-h-[30px] px-2.5 rounded-full bg-[#FF9500] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {t('ลองซิงค์ซ้ำ', 'Retry')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="macos-modal-footer flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncInfoOpen(false)}
                    className="macos-btn-secondary"
                  >
                    {t('ปิด', 'Close')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onManualSync();
                    }}
                    className="macos-btn-primary"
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
        <main className="flex-1 w-full pl-[max(0.75rem,var(--safe-area-left))] pr-[max(0.75rem,var(--safe-area-right))] sm:pl-[max(1.25rem,var(--safe-area-left))] sm:pr-[max(1.25rem,var(--safe-area-right))] md:pl-4 md:pr-[max(1.25rem,var(--safe-area-right))] lg:pl-5 lg:pr-[max(1.5rem,var(--safe-area-right))] py-2 sm:py-3.5 lg:py-4 md:pb-[max(0.875rem,var(--safe-area-bottom))] flex flex-col min-w-0 min-h-0 overflow-hidden overscroll-y-contain print:block print:p-0 print:m-0 print:max-w-none print:h-auto print:overflow-visible">
          <PullToRefreshContainer
            onRefresh={onManualSync}
            isRefreshing={syncing || sheetsSyncing}
            className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible"
          >
            <div
              key={activePage}
              className="animate-page-enter flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible"
            >
              {children}
            </div>
          </PullToRefreshContainer>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Full-bleed docked glass bar extending smoothly behind iOS Home Indicator) */}
      <nav
        aria-label={t('แถบนำทางมือถือ', 'Mobile navigation')}
        className="md:hidden shrink-0 relative z-30 w-full macos-chrome-bar border-t border-[var(--macos-hairline)] pt-1 pb-[max(0.3rem,calc(var(--safe-area-bottom)-0.4rem))] pl-[max(0.25rem,var(--safe-area-left))] pr-[max(0.25rem,var(--safe-area-right))] grid grid-cols-5 items-center print:hidden"
      >
        <button
          type="button"
          onClick={() => handleMobileNavClick('home')}
          className={`min-h-[48px] py-0.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activePage === 'home'
              ? 'text-[#007AFF] dark:text-[#0A84FF] font-semibold'
              : 'text-[var(--macos-text-secondary)]'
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
              ? 'text-[#007AFF] dark:text-[#0A84FF] font-semibold'
              : 'text-[var(--macos-text-secondary)]'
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
              ? 'text-[#007AFF] dark:text-[#0A84FF] font-semibold'
              : 'text-[var(--macos-text-secondary)]'
          }`}
        >
          <div className="relative">
            <FileText className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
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
              ? 'text-[#007AFF] dark:text-[#0A84FF] font-semibold'
              : 'text-[var(--macos-text-secondary)]'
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
              ? 'text-[#007AFF] dark:text-[#0A84FF] font-semibold'
              : 'text-[var(--macos-text-secondary)]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>{t('เพิ่มเติม', 'More')}</span>
        </button>
      </nav>

      {/* Mobile More Drawer (Frosted macOS Inset Sheet) */}
      {mobileMoreOpen &&
        createPortal(
          <div
            ref={mobileMoreDialogRef}
            className="md:hidden fixed inset-0 z-50 flex items-end"
            role="dialog"
            aria-modal="true"
            aria-label={t('เมนูเพิ่มเติม', 'More options')}
          >
            <div
              ref={mobileBackdropRef}
              className="fixed inset-0 bg-black/36 dark:bg-black/56 backdrop-blur-xs transition-opacity animate-backdrop-enter"
              onClick={dismissSheetAnimated}
              aria-hidden="true"
            />
            <div
              ref={mobileSheetRef}
              onTouchStart={handleSheetTouchStart}
              onTouchMove={handleSheetTouchMove}
              onTouchEnd={endSheetDrag}
              onTouchCancel={endSheetDrag}
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={handleSheetPointerUp}
              onPointerCancel={handleSheetPointerUp}
              className="relative z-10 w-full max-h-[85dvh] overflow-y-auto overflow-x-hidden scroll-touch overscroll-contain bg-[#F6F8FA]/95 dark:bg-[#181B22]/95 backdrop-blur-xl rounded-t-3xl border-t border-[var(--macos-hairline)] shadow-[var(--macos-inner-highlight),var(--macos-shadow-sheet)] pl-[max(1rem,var(--safe-area-left))] pr-[max(1rem,var(--safe-area-right))] pt-2 pb-[max(1.25rem,var(--safe-area-bottom))] space-y-3 will-change-transform animate-sheet-enter"
            >
              <div
                data-sheet-handle="true"
                className="touch-none select-none cursor-grab active:cursor-grabbing -mx-4 px-4 pt-1.5 pb-1"
              >
                <div className="w-10 h-1.5 bg-black/15 dark:bg-white/25 rounded-full mx-auto mb-2.5" />
                <div className="flex items-center justify-between pb-2.5 border-b border-[var(--macos-hairline)]">
                  <div>
                    <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {user.name}
                    </div>
                    <div className="text-xs text-[#007AFF] dark:text-[#0A84FF] font-medium tabular-nums">
                      {t('อัปเดตล่าสุด', 'Last updated')} {syncDisplay.timeLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={dismissSheetAnimated}
                    aria-label={t('ปิดเมนู', 'Close menu')}
                    className="macos-modal-close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleMobileNavClick('customers')}
                  className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                >
                  <Users className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{t('ฐานข้อมูลลูกค้า', 'Customers')}</span>
                </button>

                {canAccessBackorders(user.role) && (
                  <button
                    type="button"
                    onClick={() => handleMobileNavClick('backorders')}
                    className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                  >
                    <Truck className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>{t('รายการค้างส่ง', 'Backorders')}</span>
                  </button>
                )}

                {canViewBackorderRecords(user.role) && (
                  <button
                    type="button"
                    onClick={() => handleMobileNavClick('backorder-records')}
                    className="w-full min-h-[46px] flex items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-3">
                      <ClipboardList className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                      <span>{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                    </span>
                    {backordersCount > 0 && (
                      <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] text-white text-xs font-semibold flex items-center justify-center tabular-nums">
                        {backordersCount}
                      </span>
                    )}
                  </button>
                )}

                {user.role === 'Super Admin' && (
                  <button
                    type="button"
                    onClick={() => handleMobileNavClick('users')}
                    className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                  >
                    <UserCog className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>{t('จัดการผู้ใช้งาน', 'User Management')}</span>
                  </button>
                )}

                {canViewAuditLogs(user.role) && (
                  <button
                    type="button"
                    onClick={() => handleMobileNavClick('audit-log')}
                    className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                  >
                    <ShieldCheck className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>{t('ประวัติ', 'History')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onManualSync();
                  }}
                  className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                >
                  <RefreshCw className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{t('ซิงค์ข้อมูลล่าสุด', 'Sync Latest Data')}</span>
                </button>

                <PWAInstallButton
                  variant="menu-item"
                  onActionTaken={() => setMobileMoreOpen(false)}
                />

                <button
                  type="button"
                  onClick={() => handleMobileNavClick('guide')}
                  className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
                >
                  <BookOpen className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{t('คู่มือและตัวอย่าง', 'Guide & Samples')}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onLogout();
                }}
                className="w-full min-h-[46px] flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#FF3B30]/[0.10] dark:bg-[#FF453A]/[0.16] border border-[#FF3B30]/20 dark:border-[#FF453A]/25 text-[#FF3B30] dark:text-[#FF453A] active:bg-[#FF3B30]/[0.16]"
              >
                <LogOut className="w-5 h-5" />
                <span>{t('ออกจากระบบ', 'Sign Out')}</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export const AppShell = React.memo(AppShellComponent);
