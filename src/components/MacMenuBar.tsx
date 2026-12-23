import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Command,
  Globe,
  Moon,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  focusActiveSearchInput,
  isImeComposingEvent,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import { getLocale } from '../shared/i18n';
import type { PageId } from '../shared/types';

export interface MacMenuNavItem {
  id: PageId;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface MacMenuBarProps {
  activePage: PageId;
  activeTitle: string;
  navItems: MacMenuNavItem[];
  isDark: boolean;
  syncing: boolean;
  canManageSync: boolean;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onManualSync: () => void | Promise<unknown>;
  onOpenSyncInfo: () => void;
  onOpenSheetsModal: () => void;
}

type OpenMenuId = 'go' | 'view' | 'help' | null;

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  keywords: string;
  run: () => void;
}

export const MacMenuBar: React.FC<MacMenuBarProps> = ({
  activePage,
  activeTitle,
  navItems,
  isDark,
  syncing,
  canManageSync,
  onNavigate,
  onToggleTheme,
  onManualSync,
  onOpenSyncInfo,
  onOpenSheetsModal,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [openMenu, setOpenMenu] = useState<OpenMenuId>(null);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const barRef = useRef<HTMLDivElement | null>(null);
  const spotlightInputRef = useRef<HTMLInputElement | null>(null);
  const spotlightDialogRef = useRef<HTMLDivElement | null>(null);

  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  const shortcutLabel = isMac ? '⌘K' : 'Ctrl+K';

  // Live localized clock
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Close dropdown menu on outside click
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [openMenu]);

  // Global Cmd+K / Ctrl+K using e.code so Thai keyboard layouts still work
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        e.preventDefault();
        setOpenMenu(null);
        setSpotlightOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery('');
            setActiveIdx(0);
          }
          return next;
        });
        return;
      }
      if (shouldHandleEscapeKey(e)) {
        if (spotlightOpen) {
          e.preventDefault();
          e.stopPropagation();
          setSpotlightOpen(false);
        } else if (openMenu) {
          e.preventDefault();
          e.stopPropagation();
          setOpenMenu(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [openMenu, spotlightOpen]);

  // Focus input when Spotlight opens
  useEffect(() => {
    if (!spotlightOpen) return;
    const raf = requestAnimationFrame(() => {
      spotlightInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [spotlightOpen]);

  const clockLabel = useMemo(() => {
    const locale = getLocale(lang);
    try {
      const dateStr = now.toLocaleDateString(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      const timeStr = now.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      return `${dateStr}  ${timeStr}`;
    } catch {
      return now.toLocaleTimeString();
    }
  }, [now, lang]);

  const openSpotlight = () => {
    setOpenMenu(null);
    setQuery('');
    setActiveIdx(0);
    setSpotlightOpen(true);
  };

  const toggleLanguage = () => {
    setLang(lang === 'th' ? 'en' : 'th');
  };

  const paletteActions = useMemo<PaletteAction[]>(() => {
    const goGroup = t('ไปที่หน้า', 'Go to Page');
    const viewGroup = t('มุมมองและระบบ', 'View & Actions');
    const list: PaletteAction[] = navItems.map((item) => ({
      id: `nav-${item.id}`,
      group: goGroup,
      label: item.label,
      hint: activePage === item.id ? t('ปัจจุบัน', 'Current') : undefined,
      icon: <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4">{item.icon}</span>,
      keywords: `${item.id} ${item.label} go navigate page หน้า`,
      run: () => {
        setSpotlightOpen(false);
        onNavigate(item.id);
      },
    }));

    list.push(
      {
        id: 'nav-guide',
        group: goGroup,
        label: t('คู่มือและตัวอย่าง', 'Guide & Samples'),
        hint: activePage === 'guide' ? t('ปัจจุบัน', 'Current') : undefined,
        icon: <BookOpen className="w-4 h-4" />,
        keywords: 'guide help manual sample คู่มือ ตัวอย่าง',
        run: () => {
          setSpotlightOpen(false);
          onNavigate('guide');
        },
      },
      {
        id: 'action-search',
        group: viewGroup,
        label: t('โฟกัสช่องค้นหาในหน้านี้', 'Focus Page Search'),
        hint: '/',
        icon: <Search className="w-4 h-4" />,
        keywords: 'search find filter ค้นหา',
        run: () => {
          setSpotlightOpen(false);
          window.setTimeout(() => focusActiveSearchInput(document), 30);
        },
      },
      {
        id: 'action-theme',
        group: viewGroup,
        label: isDark
          ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
          : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode'),
        icon: isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        keywords: 'theme dark light mode โหมดมืด โหมดสว่าง ธีม',
        run: () => {
          setSpotlightOpen(false);
          onToggleTheme();
        },
      },
      {
        id: 'action-lang',
        group: viewGroup,
        label: lang === 'th' ? 'Switch language to English' : 'สลับภาษาเป็นภาษาไทย',
        hint: lang.toUpperCase(),
        icon: <Globe className="w-4 h-4" />,
        keywords: 'language thai english th en ภาษา ไทย อังกฤษ',
        run: () => {
          setSpotlightOpen(false);
          toggleLanguage();
        },
      },
      {
        id: 'action-sync',
        group: viewGroup,
        label: t('ซิงค์ข้อมูลล่าสุดตอนนี้', 'Sync Latest Data Now'),
        icon: <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />,
        keywords: 'sync refresh reload ซิงค์ อัปเดต รีเฟรช',
        run: () => {
          setSpotlightOpen(false);
          void onManualSync();
        },
      },
      {
        id: 'action-sync-info',
        group: viewGroup,
        label: t('ดูรายละเอียดการซิงค์ระบบ', 'View Sync Details'),
        icon: <Command className="w-4 h-4" />,
        keywords: 'status sync info details สถานะ ซิงค์',
        run: () => {
          setSpotlightOpen(false);
          onOpenSyncInfo();
        },
      }
    );

    if (canManageSync) {
      list.push({
        id: 'action-sheets',
        group: viewGroup,
        label: t('ตั้งค่าการซิงค์ Google Sheets', 'Google Sheets Sync Settings'),
        icon: <Settings2 className="w-4 h-4" />,
        keywords: 'google sheets settings csv ตั้งค่า ซิงค์',
        run: () => {
          setSpotlightOpen(false);
          onOpenSheetsModal();
        },
      });
    }

    return list;
  }, [
    activePage,
    canManageSync,
    isDark,
    lang,
    navItems,
    onManualSync,
    onNavigate,
    onOpenSheetsModal,
    onOpenSyncInfo,
    onToggleTheme,
    syncing,
    t,
  ]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return paletteActions;
    return paletteActions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
  }, [paletteActions, query]);

  const safeActiveIdx = Math.min(activeIdx, Math.max(0, filteredActions.length - 1));

  const menuBtnClass = (id: OpenMenuId) =>
    `h-[22px] px-2.5 rounded-[5px] text-[12px] font-medium leading-none flex items-center transition-colors cursor-pointer select-none whitespace-nowrap ${
      openMenu === id
        ? 'bg-[var(--macos-accent)] text-white'
        : 'text-[var(--macos-text)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10]'
    }`;

  const dropdownPanelClass =
    'absolute left-0 top-[calc(100%+4px)] min-w-[228px] max-w-[280px] rounded-[12px] border border-[var(--macos-hairline)] bg-[var(--macos-surface-elevated)] backdrop-blur-2xl shadow-[var(--macos-inner-highlight),var(--macos-shadow-float)] p-1.5 z-50 animate-modal-enter';

  const menuItemClass = (active = false) =>
    `w-full min-h-[30px] px-2.5 py-1 rounded-[7px] text-[12.5px] font-medium flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--macos-accent)] text-white'
        : 'text-[var(--macos-text)] hover:bg-[var(--macos-accent)] hover:text-white'
    }`;

  return (
    <>
      <div
        ref={barRef}
        role="menubar"
        aria-label={t('แถบเมนูระบบ', 'System Menu Bar')}
        className="hidden lg:flex fixed top-0 inset-x-0 h-7 z-[45] px-3 items-center justify-between gap-3 bg-[var(--macos-toolbar)] border-b border-[var(--macos-hairline)] backdrop-blur-xl text-[var(--macos-text)] print:hidden select-none"
      >
        {/* Left: App title + menus */}
        <div className="flex items-center gap-0.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              onNavigate('home');
            }}
            className="h-[22px] px-2 rounded-[5px] text-[12px] font-bold tracking-[-0.015em] text-[var(--macos-text)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>SSK</span>
            <span className="font-normal text-[var(--macos-text-secondary)] truncate max-w-[160px]">
              {activeTitle}
            </span>
          </button>

          {/* Go Menu */}
          <div className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'go'}
              onClick={() => setOpenMenu((prev) => (prev === 'go' ? null : 'go'))}
              onMouseEnter={() => {
                if (openMenu && openMenu !== 'go') setOpenMenu('go');
              }}
              className={menuBtnClass('go')}
            >
              {t('ไป', 'Go')}
            </button>
            {openMenu === 'go' && (
              <div role="menu" className={dropdownPanelClass}>
                {navItems.map((item) => {
                  const isCurrent = item.id === activePage;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        onNavigate(item.id);
                      }}
                      className={menuItemClass(isCurrent)}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-4 h-4 shrink-0 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5 opacity-90">
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`text-[10.5px] font-semibold px-1.5 py-0.2 rounded-full tabular-nums ${
                            isCurrent
                              ? 'bg-white/25 text-white'
                              : 'bg-black/[0.08] dark:bg-white/[0.14]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* View Menu */}
          <div className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'view'}
              onClick={() => setOpenMenu((prev) => (prev === 'view' ? null : 'view'))}
              onMouseEnter={() => {
                if (openMenu && openMenu !== 'view') setOpenMenu('view');
              }}
              className={menuBtnClass('view')}
            >
              {t('มุมมอง', 'View')}
            </button>
            {openMenu === 'view' && (
              <div role="menu" className={dropdownPanelClass}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    focusActiveSearchInput(document);
                  }}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 opacity-85" />
                    <span>{t('ค้นหาในหน้านี้', 'Search Page')}</span>
                  </span>
                  <span className="text-[11px] opacity-60 font-mono-nums">/</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={openSpotlight}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    <Command className="w-3.5 h-3.5 opacity-85" />
                    <span>{t('ค้นหาคำสั่งด่วน', 'Command Palette')}</span>
                  </span>
                  <span className="text-[11px] opacity-60 font-mono-nums">{shortcutLabel}</span>
                </button>
                <div className="my-1 border-t border-[var(--macos-hairline-subtle)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onToggleTheme();
                  }}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    {isDark ? <Sun className="w-3.5 h-3.5 opacity-85" /> : <Moon className="w-3.5 h-3.5 opacity-85" />}
                    <span>
                      {isDark ? t('สลับเป็นโหมดสว่าง', 'Light Mode') : t('สลับเป็นโหมดมืด', 'Dark Mode')}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    toggleLanguage();
                  }}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 opacity-85" />
                    <span>
                      {lang === 'th' ? 'Switch to English' : 'สลับเป็นภาษาไทย'}
                    </span>
                  </span>
                  <span className="text-[11px] opacity-60 font-mono-nums">
                    {lang.toUpperCase()}
                  </span>
                </button>
                <div className="my-1 border-t border-[var(--macos-hairline-subtle)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    void onManualSync();
                  }}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className={`w-3.5 h-3.5 opacity-85 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{t('ซิงค์ข้อมูลล่าสุด', 'Sync Now')}</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Help Menu */}
          <div className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'help'}
              onClick={() => setOpenMenu((prev) => (prev === 'help' ? null : 'help'))}
              onMouseEnter={() => {
                if (openMenu && openMenu !== 'help') setOpenMenu('help');
              }}
              className={menuBtnClass('help')}
            >
              {t('ช่วยเหลือ', 'Help')}
            </button>
            {openMenu === 'help' && (
              <div role="menu" className={dropdownPanelClass}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('guide');
                  }}
                  className={menuItemClass(activePage === 'guide')}
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-3.5 h-3.5 opacity-85" />
                    <span>{t('คู่มือและตัวอย่าง', 'Guide & Samples')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenSyncInfo();
                  }}
                  className={menuItemClass()}
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 opacity-85" />
                    <span>{t('ข้อมูลการซิงค์ระบบ', 'System Sync Info')}</span>
                  </span>
                </button>
                {canManageSync && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSheetsModal();
                    }}
                    className={menuItemClass()}
                  >
                    <span className="flex items-center gap-2">
                      <Settings2 className="w-3.5 h-3.5 opacity-85" />
                      <span>{t('ตั้งค่าการซิงค์ Google Sheets', 'Google Sheets Settings')}</span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Spotlight trigger + Live Clock */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={openSpotlight}
            aria-label={t('เปิดค้นหาคำสั่งด่วน', 'Open command palette')}
            title={t(`ค้นหาคำสั่งด่วน (${shortcutLabel})`, `Command Palette (${shortcutLabel})`)}
            className="h-[21px] px-2 rounded-[5px] text-[11.5px] font-medium text-[var(--macos-text-secondary)] hover:text-[var(--macos-text)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Search className="w-3 h-3" />
            <span className="font-mono-nums text-[10.5px] opacity-85">{shortcutLabel}</span>
          </button>
          <span
            aria-live="off"
            className="text-[11.5px] font-medium text-[var(--macos-text)] tabular-nums whitespace-nowrap px-1"
          >
            {clockLabel}
          </span>
        </div>
      </div>

      {/* Spotlight Command Palette Modal */}
      {spotlightOpen &&
        createPortal(
          <div
            ref={spotlightDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('ค้นหาคำสั่งด่วน', 'Command Palette')}
            onClick={() => setSpotlightOpen(false)}
            className="fixed inset-0 z-[80] flex items-start justify-center pt-[max(3.5rem,env(safe-area-inset-top))] sm:pt-[14vh] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/32 dark:bg-black/55 backdrop-blur-md print:hidden animate-backdrop-enter"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-lg max-h-[min(72dvh,520px)] flex flex-col overflow-hidden animate-modal-enter"
            >
              <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[var(--macos-hairline)] macos-toolbar">
                <Search className="w-4 h-4 text-[var(--macos-text-secondary)] shrink-0" />
                <input
                  ref={spotlightInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveIdx((prev) =>
                        filteredActions.length === 0 ? 0 : (prev + 1) % filteredActions.length
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveIdx((prev) =>
                        filteredActions.length === 0
                          ? 0
                          : (prev - 1 + filteredActions.length) % filteredActions.length
                      );
                    } else if (e.key === 'Enter' && filteredActions[safeActiveIdx]) {
                      e.preventDefault();
                      filteredActions[safeActiveIdx].run();
                    }
                  }}
                  placeholder={t(
                    'พิมพ์ชื่อหน้า หรือคำสั่งที่ต้องการ...',
                    'Jump to a page or run a command...'
                  )}
                  className="flex-1 min-w-0 bg-transparent border-0 text-base sm:text-sm text-[var(--macos-text)] placeholder:text-[var(--macos-text-secondary)] focus:outline-none focus:!shadow-none focus-visible:!shadow-none focus-visible:!outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSpotlightOpen(false)}
                  aria-label={t('ปิดหน้าต่างค้นหาคำสั่ง', 'Close command palette')}
                  className="macos-modal-close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-2 space-y-0.5">
                {filteredActions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[var(--macos-text-secondary)]">
                    {t('ไม่พบคำสั่งที่ตรงกัน', 'No matching commands found')}
                  </div>
                ) : (
                  filteredActions.map((action, idx) => {
                    const selected = idx === safeActiveIdx;
                    return (
                      <button
                        key={action.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={action.run}
                        className={`w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-[11px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--macos-accent)] text-white'
                            : 'text-[var(--macos-text)] hover:bg-black/[0.045] dark:hover:bg-white/[0.065]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={selected ? 'text-white' : 'text-[var(--macos-text-secondary)]'}>
                            {action.icon}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium truncate">
                              {action.label}
                            </span>
                            <span
                              className={`block text-[11px] truncate ${
                                selected ? 'text-white/75' : 'text-[var(--macos-text-secondary)]'
                              }`}
                            >
                              {action.group}
                            </span>
                          </span>
                        </span>
                        {action.hint && (
                          <span
                            className={`shrink-0 text-[11px] font-mono-nums px-2 py-0.5 rounded-md ${
                              selected
                                ? 'bg-white/20 text-white'
                                : 'bg-black/[0.05] dark:bg-white/[0.08] text-[var(--macos-text-secondary)]'
                            }`}
                          >
                            {action.hint}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="macos-modal-footer flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--macos-text-secondary)] hidden sm:inline">
                  {t('↑↓ เลือก · Enter เปิด · Esc ปิด', '↑↓ Navigate · Enter Run · Esc Close')}
                </span>
                <button
                  type="button"
                  onClick={() => setSpotlightOpen(false)}
                  className="macos-btn-secondary w-full sm:w-auto"
                >
                  {t('ปิด', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
