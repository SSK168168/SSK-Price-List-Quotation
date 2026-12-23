import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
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
  hasOtherOpenDialog,
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleCommandPaletteShortcut,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import type { PageId } from '../shared/types';

export interface CommandPaletteNavItem {
  id: PageId;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface CommandPaletteModalProps {
  activePage: PageId;
  navItems: CommandPaletteNavItem[];
  isDark: boolean;
  syncing: boolean;
  canManageSync: boolean;
  onNavigate: (page: PageId) => void;
  onToggleTheme: () => void;
  onManualSync: () => void | Promise<unknown>;
  onOpenSyncInfo: () => void;
  onOpenSheetsModal: () => void;
  onOpenProductSpotlight: () => void;
}

interface PaletteAction {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: React.ReactNode;
  hint?: string;
  run: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  activePage,
  navItems,
  isDark,
  syncing,
  canManageSync,
  onNavigate,
  onToggleTheme,
  onManualSync,
  onOpenSyncInfo,
  onOpenSheetsModal,
  onOpenProductSpotlight,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (shouldHandleCommandPaletteShortcut(e)) {
        if (!open) {
          if (hasOtherOpenDialog([], document)) return;
          const active = document.activeElement;
          if (active instanceof HTMLElement) {
            previousFocusRef.current = active;
          }
          e.preventDefault();
          e.stopPropagation();
          setQuery('');
          setActiveIdx(0);
          setOpen(true);
        } else if (isTopmostDialog(dialogRef.current)) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        return;
      }
      if (open && shouldHandleEscapeKey(e) && isTopmostDialog(dialogRef.current)) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  useEffect(() => {
    if (open) {
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    const target = previousFocusRef.current;
    previousFocusRef.current = null;
    if (target && document.body.contains(target)) {
      requestAnimationFrame(() => target.focus());
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const pageGroup = t('ไปที่หน้า', 'Go to Page');
    const actionGroup = t('คำสั่งด่วน', 'Quick Actions');
    const list: PaletteAction[] = [
      {
        id: 'action-product-spotlight',
        label: t('ค้นหาสินค้า', 'Search Products'),
        group: actionGroup,
        keywords: 'product search spotlight สินค้า ค้นหา',
        icon: <Search className="w-4 h-4" />,
        hint: 'Ctrl+Space / /',
        run: () => {
          setOpen(false);
          requestAnimationFrame(() => onOpenProductSpotlight());
        },
      },
      ...navItems.map((item) => ({
        id: `nav-${item.id}`,
        label: item.label,
        group: pageGroup,
        keywords: `${item.id} ${item.label}`,
        icon: item.icon,
        hint: item.id === activePage ? t('ปัจจุบัน', 'Current') : undefined,
        run: () => {
          setOpen(false);
          onNavigate(item.id);
        },
      })),
      {
        id: 'action-focus-search',
        label: t('โฟกัสช่องค้นหาในหน้านี้', 'Focus Search in Page'),
        group: actionGroup,
        keywords: 'search find filter ค้นหา กรอง',
        icon: <Search className="w-4 h-4" />,
        hint: 'F',
        run: () => {
          setOpen(false);
          window.setTimeout(() => focusActiveSearchInput(document), 30);
        },
      },
      {
        id: 'action-theme',
        label: isDark
          ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
          : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode'),
        group: actionGroup,
        keywords: 'theme dark light mode โหมดมืด โหมดสว่าง',
        icon: isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        run: () => {
          setOpen(false);
          onToggleTheme();
        },
      },
      {
        id: 'action-lang',
        label: lang === 'th' ? 'Switch to English' : 'สลับเป็นภาษาไทย',
        group: actionGroup,
        keywords: 'language thai english th en ภาษา',
        icon: <Globe className="w-4 h-4" />,
        run: () => {
          setOpen(false);
          setLang(lang === 'th' ? 'en' : 'th');
        },
      },
      {
        id: 'action-sync',
        label: t('ซิงค์ข้อมูลล่าสุด', 'Sync Latest Data'),
        group: actionGroup,
        keywords: 'sync refresh ซิงค์ รีเฟรช',
        icon: <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />,
        run: () => {
          setOpen(false);
          onManualSync();
        },
      },
      {
        id: 'action-guide',
        label: t('คู่มือและตัวอย่าง', 'Guide & Samples'),
        group: actionGroup,
        keywords: 'guide help manual คู่มือ ช่วยเหลือ',
        icon: <BookOpen className="w-4 h-4" />,
        run: () => {
          setOpen(false);
          onNavigate('guide');
        },
      },
      {
        id: 'action-sync-info',
        label: t('ข้อมูลการซิงค์ระบบ', 'System Sync Information'),
        group: actionGroup,
        keywords: 'sync status info สถานะ ซิงค์',
        icon: <RefreshCw className="w-4 h-4" />,
        run: () => {
          setOpen(false);
          onOpenSyncInfo();
        },
      },
    ];
    if (canManageSync) {
      list.push({
        id: 'action-sheets',
        label: t('ตั้งค่า Google Sheets', 'Google Sheets Settings'),
        group: actionGroup,
        keywords: 'google sheets settings ตั้งค่า',
        icon: <Settings2 className="w-4 h-4" />,
        run: () => {
          setOpen(false);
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
    onOpenProductSpotlight,
    onOpenSheetsModal,
    onOpenSyncInfo,
    onToggleTheme,
    setLang,
    syncing,
    t,
  ]);

  const filteredActions = useMemo(() => {
    const kw = query.trim().toLowerCase();
    if (!kw) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(kw) ||
        a.group.toLowerCase().includes(kw) ||
        a.keywords.toLowerCase().includes(kw)
    );
  }, [actions, query]);

  const safeActiveIdx =
    filteredActions.length === 0 ? 0 : Math.min(activeIdx, filteredActions.length - 1);

  if (!open) return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('ค้นหาคำสั่งด่วน', 'Quick Command Palette')}
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[max(3.5rem,env(safe-area-inset-top))] sm:pt-[14vh] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/32 dark:bg-black/55 backdrop-blur-md print:hidden animate-backdrop-enter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="macos-sheet w-full max-w-lg max-h-[min(72dvh,520px)] flex flex-col overflow-hidden animate-modal-enter"
      >
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[var(--macos-hairline)] macos-toolbar">
          <Search className="w-4 h-4 text-[var(--macos-text-secondary)] shrink-0" />
          <input
            ref={inputRef}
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
            onClick={() => setOpen(false)}
            aria-label={t('ปิดหน้าต่างค้นหาคำสั่ง', 'Close command palette')}
            className="macos-modal-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-2 space-y-0.5">
          {filteredActions.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--macos-text-secondary)]">
              {t('ไม่พบคำสั่งที่ค้นหา', 'No matching commands')}
            </div>
          ) : (
            filteredActions.map((action, idx) => {
              const isActive = idx === safeActiveIdx;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={action.run}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-[10px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--macos-accent)] text-white'
                      : 'text-[var(--macos-text)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`shrink-0 ${isActive ? 'text-white' : 'text-[var(--macos-text-secondary)]'}`}>
                      {action.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium truncate">{action.label}</span>
                      <span
                        className={`block text-[11px] truncate ${
                          isActive ? 'text-white/80' : 'text-[var(--macos-text-secondary)]'
                        }`}
                      >
                        {action.group}
                      </span>
                    </span>
                  </span>
                  {action.hint && (
                    <span
                      className={`shrink-0 text-[11px] px-1.5 py-0.5 rounded-md ${
                        isActive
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
          <span className="text-[11px] text-[var(--macos-text-secondary)]">
            {t('↑↓ เลือก · Enter เปิด · Esc ปิด', '↑↓ Select · Enter Open · Esc Close')}
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="macos-btn-secondary"
          >
            {t('ปิด', 'Close')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
