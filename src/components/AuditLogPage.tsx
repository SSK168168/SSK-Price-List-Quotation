import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  FileX,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  filterAuditLogs,
  formatPaymentTermDisplay,
  shouldShowAuditLogActor,
} from '../shared/auditLog';
import { getLocale } from '../shared/i18n';
import { isImeComposingEvent } from '../shared/keyboardNav';
import { paginateItems } from '../shared/pagination';
import { formatPrice } from '../shared/quotationMath';
import type { NotificationFocusTarget } from '../shared/notificationHelpers';
import type { AuditLogCategory, AuditLogEntry } from '../shared/types';
import { PaginationBar } from './PaginationBar';

interface AuditLogPageProps {
  auditLogs: AuditLogEntry[];
  focusTarget?: NotificationFocusTarget | null;
  onRefresh?: () => Promise<void> | void;
  onDeleteAll?: () => Promise<void> | void;
  onDeleteEntry?: (id: string) => Promise<void> | void;
}

export const AuditLogPage: React.FC<AuditLogPageProps> = ({
  auditLogs,
  focusTarget = null,
  onRefresh,
  onDeleteAll,
  onDeleteEntry,
}) => {
  const { lang, t } = useLanguage();
  const [category, setCategory] = useState<'all' | AuditLogCategory>('all');
  const [query, setQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const entryRefs = useRef<(HTMLDivElement | null)[]>([]);
  const lastHandledFocusNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focusTarget || focusTarget.page !== 'audit-log') return;
    if (lastHandledFocusNonceRef.current === focusTarget.nonce) return;
    lastHandledFocusNonceRef.current = focusTarget.nonce;
    setCategory('all');
    setCurrentPage(1);
    const nextSearch = (focusTarget.searchQuery ?? '').trim();
    setQuery(nextSearch);
    if (nextSearch) {
      const kw = nextSearch.toLowerCase();
      const matched = auditLogs.find(
        (entry) =>
          (entry.targetId || '').toLowerCase() === kw ||
          (entry.summary || '').toLowerCase().includes(kw) ||
          (entry.targetLabel || '').toLowerCase().includes(kw)
      );
      if (matched) {
        setExpandedId(matched.id);
      }
    }
  }, [focusTarget, auditLogs]);

  const focusEntry = (index: number) => {
    const target = entryRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const counts = useMemo(() => {
    const map: Record<'all' | AuditLogCategory, number> = {
      all: auditLogs.length,
      product_price: 0,
      payment_term: 0,
      quotation_delete: 0,
      backorder_delete: 0,
    };
    for (const item of auditLogs) {
      if (item.category in map) {
        map[item.category] += 1;
      }
    }
    return map;
  }, [auditLogs]);

  const filtered = useMemo(
    () => filterAuditLogs(auditLogs, { category, query }),
    [auditLogs, category, query]
  );

  const { pageItems, safePage, totalPages, totalItems, startItem, endItem } = useMemo(
    () => paginateItems(filtered, currentPage),
    [filtered, currentPage]
  );

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    if (listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  };

  const handleManualRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso || '-';
    return d.toLocaleString(getLocale(lang), {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  };

  const getCategoryMeta = (cat: AuditLogCategory) => {
    if (cat === 'product_price') {
      return {
        label: t('แก้ไขราคาสินค้า', 'Price Edit'),
        icon: <Tag className="w-3.5 h-3.5" />,
        iconBox:
          'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#409CFF]',
        accentText: 'text-[#007AFF] dark:text-[#409CFF]',
      };
    }
    if (cat === 'payment_term') {
      return {
        label: t('เปลี่ยนเงื่อนไขชำระ', 'Payment Term'),
        icon: <CreditCard className="w-3.5 h-3.5" />,
        iconBox:
          'bg-[#5856D6]/12 text-[#5856D6] dark:bg-[#5E5CE6]/20 dark:text-[#8E8CFF]',
        accentText: 'text-[#5856D6] dark:text-[#8E8CFF]',
      };
    }
    if (cat === 'quotation_delete') {
      return {
        label: t('ลบใบเสนอราคา', 'Quote Deleted'),
        icon: <FileX className="w-3.5 h-3.5" />,
        iconBox:
          'bg-[#FF3B30]/12 text-[#D70015] dark:bg-[#FF453A]/18 dark:text-[#FF6961]',
        accentText: 'text-[#D70015] dark:text-[#FF6961]',
      };
    }
    return {
      label: t('ลบค้างส่ง', 'Backorder Deleted'),
      icon: <Trash2 className="w-3.5 h-3.5" />,
      iconBox:
        'bg-[#FF9500]/14 text-amber-700 dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A]',
      accentText: 'text-amber-700 dark:text-[#FF9F0A]',
    };
  };

  const filterButtons: Array<{
    key: 'all' | AuditLogCategory;
    label: string;
    shortLabel: string;
  }> = [
    { key: 'all', label: t('ทั้งหมด', 'All'), shortLabel: t('ทั้งหมด', 'All') },
    { key: 'product_price', label: t('แก้ไขราคาสินค้า', 'Price Edits'), shortLabel: t('ราคา', 'Prices') },
    { key: 'payment_term', label: t('เปลี่ยนเงื่อนไขชำระ', 'Payment Terms'), shortLabel: t('เงื่อนไขชำระ', 'Terms') },
    { key: 'quotation_delete', label: t('ลบใบเสนอราคา', 'Deleted Quotes'), shortLabel: t('ลบใบเสนอราคา', 'Quotes') },
    { key: 'backorder_delete', label: t('ลบค้างส่ง', 'Deleted Backorders'), shortLabel: t('ลบค้างส่ง', 'Backorders') },
  ];

  return (
    <div className="flex flex-col gap-3 flex-1 min-w-0 min-h-0 overflow-hidden w-full">
      {/* macOS Pane Header (heading hidden on mobile to avoid duplicating top bar title) */}
      <header className="shrink-0 flex items-center justify-end sm:justify-between gap-2.5 px-0.5">
        <div className="hidden sm:flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h2 className="text-[19px] sm:text-[21px] font-bold tracking-[-0.025em] text-[#1D1D1F] dark:text-[#F5F5F7] leading-tight truncate">
              {t('ประวัติ', 'History')}
            </h2>
            <p className="text-[12px] text-[var(--macos-text-secondary)] truncate">
              {t(
                'บันทึกเวลา ค่าเดิม–ค่าใหม่ และรายการที่ถูกลบย้อนหลัง',
                'Tracks timestamps, before/after values, and deleted records.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {onDeleteAll && (
            <button
              type="button"
              onClick={onDeleteAll}
              disabled={refreshing || auditLogs.length === 0}
              className="min-h-[38px] sm:min-h-[34px] px-3.5 rounded-full macos-glass-btn hover:!bg-[#FF3B30]/[0.09] dark:hover:!bg-[#FF453A]/[0.16] text-[12px] font-medium text-[#D70015] dark:text-[#FF453A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('ล้างประวัติทั้งหมด', 'Clear All')}</span>
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="min-h-[38px] sm:min-h-[34px] px-3.5 rounded-full macos-glass-btn text-[12px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t('รีเฟรชประวัติ', 'Refresh')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Unified macOS Segmented Control + Search Field Toolbar */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="relative max-w-full self-start">
          <div
            role="tablist"
            aria-label={t('ตัวกรองประเภทประวัติ', 'History category filter')}
            className="flex items-center overflow-x-auto max-w-full p-[3px] pr-6 sm:pr-[3px] rounded-full bg-black/[0.05] dark:bg-white/[0.07] border border-[var(--macos-hairline-subtle)] gap-[2px]"
          >
            {filterButtons.map((btn) => {
              const active = category === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(btn.key);
                    setCurrentPage(1);
                  }}
                  className={`shrink-0 whitespace-nowrap min-h-[38px] sm:min-h-[30px] px-3 rounded-full text-[12px] inline-flex items-center gap-1.5 transition-[background-color,color,box-shadow,transform] duration-150 cursor-pointer active:scale-[0.97] ${
                    active
                      ? 'bg-white/95 dark:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_3px_rgba(15,23,42,0.08),0_2px_6px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_6px_rgba(0,0,0,0.32)]'
                      : 'text-[#1D1D1F]/70 dark:text-[#E5E5EA]/70 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] font-medium'
                  }`}
                >
                  <span className="sm:hidden">{btn.shortLabel}</span>
                  <span className="hidden sm:inline">{btn.label}</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      active
                        ? 'text-[#007AFF] dark:text-[#409CFF] font-semibold'
                        : 'text-[var(--macos-text-secondary)]'
                    }`}
                  >
                    {counts[btn.key].toLocaleString('en-US')}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="sm:hidden pointer-events-none absolute inset-y-0 right-0 w-7 rounded-r-full bg-gradient-to-l from-[var(--macos-bg,#F2F2F7)]/90 dark:from-[#0B111B]/85 to-transparent"
          />
        </div>

        <div className="relative w-full lg:w-[340px] xl:w-[380px] shrink-0">
          <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
          <input
            ref={searchInputRef}
            type="text"
            data-search-input="true"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentPage(1);
            }}
            onKeyDown={(e) => {
              if (isImeComposingEvent(e)) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                if (query) {
                  setQuery('');
                  setCurrentPage(1);
                } else {
                  e.currentTarget.blur();
                }
              } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
                if (pageItems.length > 0) {
                  e.preventDefault();
                  focusEntry(0);
                }
              }
            }}
            placeholder={t(
              'ค้นหารหัสสินค้า, ชื่อลูกค้า, PO, ผู้แก้ไข...',
              'Search code, customer, PO, actor...'
            )}
            className="w-full min-h-[40px] sm:min-h-[42px] macos-glass-btn rounded-full pl-10 pr-10 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF] transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCurrentPage(1);
                searchInputRef.current?.focus();
              }}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* macOS Inset Grouped History List (hugs content cleanly instead of stretching empty space) */}
      <div className="min-h-0 max-h-full flex flex-col macos-panel rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        {pageItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-4 text-center space-y-1.5">
            <ShieldCheck className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <div className="text-[13.5px] font-semibold text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
              {auditLogs.length === 0
                ? t('ยังไม่มีประวัติในระบบ', 'No history entries recorded yet')
                : t('ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา', 'No matching audit entries found')}
            </div>
            <p className="text-[12px] text-[var(--macos-text-secondary)] max-w-md">
              {t(
                'ระบบจะบันทึกอัตโนมัติเมื่อมีการแก้ราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง',
                'Entries are logged automatically on product price edits, payment term updates, and quotation/backorder deletions.'
              )}
            </p>
          </div>
        ) : (
          <div
            ref={listScrollRef}
            className="min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]"
          >
            {pageItems.map((entry, idx) => {
              const isExpanded = expandedId === entry.id;
              const hasPreview = Array.isArray(entry.itemsPreview) && entry.itemsPreview.length > 0;
              const before = entry.before || {};
              const after = entry.after || {};
              const meta = getCategoryMeta(entry.category);

              const beforePrice = Number(before.price) || 0;
              const afterPrice = Number(after.price) || 0;
              const priceChanged = Math.abs(beforePrice - afterPrice) > 0.001;
              const beforeDisc = String(before.discount ?? '-');
              const afterDisc = String(after.discount ?? '-');
              const discChanged = beforeDisc !== afterDisc;
              const beforeCash = String(before.cashPercent ?? '-');
              const afterCash = String(after.cashPercent ?? '-');
              const cashChanged = beforeCash !== afterCash;

              return (
                <div
                  key={entry.id}
                  ref={(el) => {
                    entryRefs.current[idx] = el;
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (idx < pageItems.length - 1) focusEntry(idx + 1);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (idx === 0) searchInputRef.current?.focus();
                      else focusEntry(idx - 1);
                    } else if (e.key === 'ArrowLeft') {
                      if (safePage > 1) {
                        e.preventDefault();
                        handlePageChange(safePage - 1);
                        requestAnimationFrame(() => focusEntry(0));
                      }
                    } else if (e.key === 'ArrowRight') {
                      if (safePage < totalPages) {
                        e.preventDefault();
                        handlePageChange(safePage + 1);
                        requestAnimationFrame(() => focusEntry(0));
                      }
                    } else if (e.key === 'Enter' && hasPreview) {
                      e.preventDefault();
                      setExpandedId((prev) => (prev === entry.id ? null : entry.id));
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      if (isExpanded) setExpandedId(null);
                      else searchInputRef.current?.focus();
                    }
                  }}
                  className="group px-3.5 sm:px-5 py-3 hover:bg-[#007AFF]/[0.03] dark:hover:bg-[#0A84FF]/[0.06] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#007AFF] dark:focus-visible:ring-[#0A84FF]"
                >
                  <div className="flex items-start gap-3">
                    {/* macOS Category Icon Tile */}
                    <div
                      className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBox}`}
                    >
                      {meta.icon}
                    </div>

                    {/* Main Content */}
                    <div className="flex-1 min-w-0 space-y-1">
                      {/* Title + Right Metadata */}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-1 md:gap-4 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                          <span className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] break-words leading-snug">
                            {entry.targetLabel}
                          </span>
                          <span className={`text-[11px] font-medium ${meta.accentText} shrink-0`}>
                            {meta.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                          {shouldShowAuditLogActor(entry) && (
                            <>
                              <span className="inline-flex items-center gap-1 font-medium text-[#1D1D1F]/80 dark:text-[#E5E5EA]">
                                <UserCheck className="w-3 h-3 text-[#007AFF] dark:text-[#409CFF]" />
                                {entry.actorName}
                                {entry.actorName !== entry.actorUsername
                                  ? ` (@${entry.actorUsername})`
                                  : ''}
                                <span className="font-normal text-[var(--macos-text-secondary)]">
                                  · {entry.actorRole}
                                </span>
                              </span>
                              <span className="hidden sm:inline" aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 opacity-70" />
                            {formatTimestamp(entry.createdAt)}
                          </span>
                          {onDeleteEntry && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onDeleteEntry(entry.id);
                              }}
                              title={t('ลบรายการนี้', 'Delete this record')}
                              aria-label={t('ลบประวัติรายการนี้', 'Delete this record')}
                              className="p-1 rounded-[6px] text-[var(--macos-text-secondary)] hover:text-[#FF3B30] hover:bg-[#FF3B30]/[0.10] dark:hover:bg-[#FF453A]/20 opacity-75 group-hover:opacity-100 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Product Price Inline Diff */}
                      {entry.category === 'product_price' && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] tabular-nums pt-0.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-[var(--macos-text-secondary)] text-[11.5px]">
                              {t('ราคา', 'Price')}
                            </span>
                            {priceChanged ? (
                              <>
                                <span className="text-[var(--macos-text-secondary)] line-through decoration-[#FF3B30]/60">
                                  {formatPrice(beforePrice)} ฿
                                </span>
                                <ArrowRight className="w-3 h-3 text-[var(--macos-text-secondary)] shrink-0" />
                                <strong className="text-[#007AFF] dark:text-[#409CFF] font-semibold">
                                  {formatPrice(afterPrice)} ฿
                                </strong>
                              </>
                            ) : (
                              <span className="text-[#1D1D1F]/80 dark:text-[#D1D1D6]">
                                {formatPrice(afterPrice)} ฿
                              </span>
                            )}
                          </span>

                          <span className="hidden sm:inline text-[var(--macos-hairline)] select-none" aria-hidden="true">
                            |
                          </span>

                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-[var(--macos-text-secondary)] text-[11.5px]">
                              {t('ส่วนลด', 'Disc')}
                            </span>
                            {discChanged ? (
                              <>
                                <span className="text-[var(--macos-text-secondary)] line-through decoration-[#FF3B30]/60">
                                  {beforeDisc}
                                </span>
                                <ArrowRight className="w-3 h-3 text-[var(--macos-text-secondary)] shrink-0" />
                                <strong className="text-[#007AFF] dark:text-[#409CFF] font-semibold">
                                  {afterDisc}
                                </strong>
                              </>
                            ) : (
                              <span className="text-[#1D1D1F]/80 dark:text-[#D1D1D6]">
                                {afterDisc}
                              </span>
                            )}
                          </span>

                          <span className="hidden sm:inline text-[var(--macos-hairline)] select-none" aria-hidden="true">
                            |
                          </span>

                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-[var(--macos-text-secondary)] text-[11.5px]">
                              {t('เงินสด', 'Cash')}
                            </span>
                            {cashChanged ? (
                              <>
                                <span className="text-[var(--macos-text-secondary)] line-through decoration-[#FF3B30]/60">
                                  {beforeCash}
                                </span>
                                <ArrowRight className="w-3 h-3 text-[var(--macos-text-secondary)] shrink-0" />
                                <strong className="text-[#007AFF] dark:text-[#409CFF] font-semibold">
                                  {afterCash}
                                </strong>
                              </>
                            ) : (
                              <span className="text-[#1D1D1F]/80 dark:text-[#D1D1D6]">
                                {afterCash}
                              </span>
                            )}
                          </span>
                        </div>
                      )}

                      {/* Payment Term Inline Diff */}
                      {entry.category === 'payment_term' && (
                        <div className="flex flex-wrap items-center gap-2 text-[12.5px] pt-0.5">
                          <span className="text-[11.5px] text-[var(--macos-text-secondary)]">
                            {t('เงื่อนไขชำระ', 'Payment Term')}
                          </span>
                          <span className="text-[var(--macos-text-secondary)] line-through decoration-[#FF3B30]/60">
                            {String(
                              before.paymentTermLabel ||
                                formatPaymentTermDisplay(String(before.paymentTerm || ''))
                            )}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[#5856D6] dark:text-[#8E8CFF] shrink-0" />
                          <strong className="text-[#5856D6] dark:text-[#8E8CFF] font-semibold">
                            {String(
                              after.paymentTermLabel ||
                                formatPaymentTermDisplay(String(after.paymentTerm || ''))
                            )}
                          </strong>
                        </div>
                      )}

                      {/* Deleted Record Compact Summary & Expandable Items */}
                      {(entry.category === 'quotation_delete' ||
                        entry.category === 'backorder_delete') && (
                        <div className="pt-1 space-y-2 text-[12px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] tabular-nums text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                              <span>
                                <span className="text-[var(--macos-text-secondary)]">
                                  {t('วันที่เอกสาร', 'Doc Date')}:{' '}
                                </span>
                                <strong className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {String(before.date || '-')}
                                </strong>
                              </span>
                              <span>
                                <span className="text-[var(--macos-text-secondary)]">
                                  {t('ลูกค้า', 'Customer')}:{' '}
                                </span>
                                <strong className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {String(before.customerName || '-')}
                                  {before.customerBranch ? ` (${String(before.customerBranch)})` : ''}
                                </strong>
                              </span>
                              <span>
                                <span className="text-[var(--macos-text-secondary)]">
                                  {entry.category === 'quotation_delete'
                                    ? t('เงื่อนไขชำระ', 'Payment Term')
                                    : t('เลขที่ PO', 'PO #')}
                                  :{' '}
                                </span>
                                <strong className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {entry.category === 'quotation_delete'
                                    ? String(
                                        before.paymentTermLabel ||
                                          formatPaymentTermDisplay(String(before.paymentTerm || ''))
                                      )
                                    : String(before.poNumber || '-')}
                                </strong>
                              </span>
                              <span>
                                <span className="text-[var(--macos-text-secondary)]">
                                  {t('ยอดสุทธิเดิม', 'Grand Total')}:{' '}
                                </span>
                                <strong className="text-[#D70015] dark:text-[#FF6961] font-semibold">
                                  {formatPrice(Number(before.grandTotal) || 0)} ฿
                                </strong>
                              </span>
                            </div>

                            {hasPreview && (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() =>
                                  setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                                }
                                className="inline-flex items-center gap-1 h-[26px] px-2.5 rounded-[7px] text-[11px] font-medium border border-[var(--macos-hairline)] bg-white/80 dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                              >
                                <span>
                                  {isExpanded
                                    ? t('ซ่อนรายการสินค้า', 'Hide items')
                                    : t(
                                        `ดูรายการสินค้า (${entry.itemsPreview?.length || 0})`,
                                        `View items (${entry.itemsPreview?.length || 0})`
                                      )}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          {Boolean(before.note) && (
                            <div className="text-[11.5px] text-[var(--macos-text-secondary)]">
                              {t('หมายเหตุเดิม:', 'Note:')} {String(before.note)}
                            </div>
                          )}

                          {isExpanded && hasPreview && (
                            <div className="overflow-x-auto overflow-y-auto max-h-[320px] scroll-touch rounded-[10px] border border-[var(--macos-hairline)] bg-black/[0.015] dark:bg-white/[0.025]">
                              <table className="w-full text-left text-[11.5px] border-collapse">
                                <thead className="macos-table-sticky-head">
                                  <tr className="text-center">
                                    <th className="p-2 text-center font-semibold">{t('รหัส', 'Code')}</th>
                                    <th className="p-2 text-center font-semibold">{t('รายการสินค้า', 'Product')}</th>
                                    <th className="p-2 text-center font-semibold">{t('จำนวน', 'Qty')}</th>
                                    <th className="p-2 text-center font-semibold">{t('ราคาเดิม', 'Price')}</th>
                                    <th className="p-2 text-center font-semibold">{t('ส่วนลด', 'Disc')}</th>
                                    <th className="p-2 text-center font-semibold">{t('รวมเงิน', 'Amount')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--macos-hairline-subtle)] tabular-nums">
                                  {entry.itemsPreview!.map((it, i) => (
                                    <tr key={`${entry.id}-it-${i}`}>
                                      <td className="p-2 font-mono-nums font-medium text-[#007AFF] dark:text-[#409CFF]">
                                        {it.code}
                                      </td>
                                      <td className="p-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                                        {it.name}
                                      </td>
                                      <td className="p-2 text-right">
                                        {it.qty} {it.unit}
                                      </td>
                                      <td className="p-2 text-right">
                                        {formatPrice(it.price)}
                                      </td>
                                      <td className="p-2 text-center">
                                        {it.statusMode === 'free'
                                          ? t('แถม', 'Free')
                                          : it.statusMode === 'dash'
                                            ? '-'
                                            : it.discount || '0%'}
                                      </td>
                                      <td className="p-2 text-right font-semibold">
                                        {formatPrice(it.lineTotal ?? 0)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <PaginationBar
          safePage={safePage}
          totalPages={totalPages}
          totalItems={totalItems}
          startItem={startItem}
          endItem={endItem}
          onPageChange={handlePageChange}
        />
      </div>
    </div>
  );
};
