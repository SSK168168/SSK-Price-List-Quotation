import React, { useMemo, useRef, useState } from 'react';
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
import type { AuditLogCategory, AuditLogEntry } from '../shared/types';
import { PaginationBar } from './PaginationBar';

interface AuditLogPageProps {
  auditLogs: AuditLogEntry[];
  onRefresh?: () => Promise<void> | void;
  onDeleteAll?: () => Promise<void> | void;
  onDeleteEntry?: (id: string) => Promise<void> | void;
}

export const AuditLogPage: React.FC<AuditLogPageProps> = ({
  auditLogs,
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

  const renderCategoryBadge = (cat: AuditLogCategory) => {
    if (cat === 'product_price') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-100 text-sky-800 dark:bg-[#0A84FF]/18 dark:text-[#409CFF]">
          <Tag className="w-3 h-3" />
          {t('แก้ไขราคาสินค้า', 'Price Edit')}
        </span>
      );
    }
    if (cat === 'payment_term') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
          <CreditCard className="w-3 h-3" />
          {t('เปลี่ยนเงื่อนไขชำระ', 'Payment Term')}
        </span>
      );
    }
    if (cat === 'quotation_delete') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FF3B30]/[0.12] text-rose-800 dark:bg-[#FF453A]/[0.14] dark:text-[#FF6961]">
          <FileX className="w-3 h-3" />
          {t('ลบใบเสนอราคา', 'Quote Deleted')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <Trash2 className="w-3 h-3" />
        {t('ลบค้างส่ง', 'Backorder Deleted')}
      </span>
    );
  };

  const filterButtons: Array<{
    key: 'all' | AuditLogCategory;
    label: string;
  }> = [
    { key: 'all', label: t('ทั้งหมด', 'All') },
    { key: 'product_price', label: t('แก้ไขราคาสินค้า', 'Price Edits') },
    { key: 'payment_term', label: t('เปลี่ยนเงื่อนไขชำระ', 'Payment Terms') },
    { key: 'quotation_delete', label: t('ลบใบเสนอราคา', 'Deleted Quotes') },
    { key: 'backorder_delete', label: t('ลบค้างส่ง', 'Deleted Backorders') },
  ];

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 macos-panel p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center sm:items-start gap-2.5 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#007AFF] dark:bg-[#0A84FF] text-white flex items-center justify-center shrink-0 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('ประวัติ', 'History')}
            </h2>
            <p className="hidden sm:block text-xs text-[var(--macos-text-secondary)]">
              {t(
                'บันทึกผู้ดำเนินการ เวลา และค่าเดิมย้อนหลังเมื่อแก้ไขราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง',
                'Tracks who changed product prices, altered payment terms, or deleted quotations/backorders with full prior values.'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onDeleteAll && (
            <button
              type="button"
              onClick={onDeleteAll}
              disabled={refreshing || auditLogs.length === 0}
              className="min-h-[34px] sm:min-h-[38px] px-3 sm:px-4 py-1 sm:py-1.5 rounded-full border border-[#FF3B30]/25 dark:border-[#FF453A]/30 bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.14] hover:bg-[#FF3B30]/[0.15] dark:hover:bg-[#FF453A]/22 text-xs font-semibold text-[#D70015] dark:text-[#FF453A] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('ล้างประวัติทั้งหมด', 'Clear Audit History')}</span>
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="min-h-[34px] sm:min-h-[38px] px-3 sm:px-4 py-1 sm:py-1.5 rounded-full border border-[var(--macos-hairline)] bg-[var(--macos-surface)] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t('รีเฟรชประวัติ', 'Refresh')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="shrink-0 macos-panel p-2.5 sm:p-3.5 space-y-2 sm:space-y-3">
        <div className="flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          {filterButtons.map((btn) => {
            const active = category === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => {
                  setCategory(btn.key);
                  setCurrentPage(1);
                }}
                className={`shrink-0 whitespace-nowrap min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                    : 'bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F] dark:text-[#D1D1D6] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-[#242428] text-[#48484A] dark:text-[#D1D1D6]'
                  }`}
                >
                  {counts[btn.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
              'ค้นหาผู้แก้ไข, รหัสสินค้า, ชื่อลูกค้า, เลขใบเสนอราคา, PO...',
              'Search actor, product code, customer, quote #, PO...'
            )}
            className="w-full min-h-[40px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-full pl-10 pr-9 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCurrentPage(1);
              }}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.06] dark:hover:bg-white/[0.1]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Log Entries */}
      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center space-y-1.5">
            <ShieldCheck className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <div className="text-sm font-semibold text-[var(--macos-text-secondary)]">
              {auditLogs.length === 0
                ? t('ยังไม่มีประวัติในระบบ', 'No history entries recorded yet')
                : t('ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา', 'No matching audit entries found')}
            </div>
            <p className="text-xs text-[var(--macos-text-secondary)]">
              {t(
                'ระบบจะบันทึกอัตโนมัติเมื่อมีการแก้ราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง',
                'Entries are logged automatically on product price edits, payment term updates, and quotation/backorder deletions.'
              )}
            </p>
          </div>
        ) : (
          <div
            ref={listScrollRef}
            className="flex-1 min-h-0 overflow-y-auto scroll-touch p-2.5 sm:p-3.5 space-y-2.5 bg-[#F5F5F7]/45 dark:bg-[#161618]/35"
          >
            {pageItems.map((entry, idx) => {
              const isExpanded = expandedId === entry.id;
              const hasPreview = Array.isArray(entry.itemsPreview) && entry.itemsPreview.length > 0;
              const before = entry.before || {};
              const after = entry.after || {};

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
                className="macos-panel p-3.5 sm:p-4 space-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:focus-visible:ring-[#0A84FF]"
              >
                {/* Top Meta Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {renderCategoryBadge(entry.category)}
                    <span className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                      {entry.targetLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                    {shouldShowAuditLogActor(entry) && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1D1D1F]/85 dark:text-[#F5F5F7]">
                        <UserCheck className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                        {entry.actorName}
                        {entry.actorName !== entry.actorUsername ? ` (@${entry.actorUsername})` : ''}
                        <span className="text-[10px] font-medium text-[var(--macos-text-secondary)]">
                          · {entry.actorRole}
                        </span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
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
                        className="p-1.5 rounded-full text-[var(--macos-text-secondary)] hover:text-[#FF3B30] hover:bg-[#FF3B30]/[0.10] dark:hover:bg-[#FF453A]/20 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Human Summary */}
                <div className="text-xs sm:text-sm font-medium text-[#1D1D1F]/85 dark:text-[#F5F5F7]">
                  {entry.summary}
                </div>

                {/* Before / After Comparison Box */}
                {entry.category === 'product_price' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="rounded-xl border border-[var(--macos-hairline)] bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--macos-text-secondary)]">
                        {t('ค่าเดิม (Before)', 'Previous Value')}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                        <span>
                          {t('ราคา:', 'Price:')}{' '}
                          <strong>{formatPrice(Number(before.price) || 0)} ฿</strong>
                        </span>
                        <span>
                          {t('ส่วนลด:', 'Disc:')}{' '}
                          <strong>{String(before.discount ?? '-')}</strong>
                        </span>
                        <span>
                          {t('เงินสด:', 'Cash:')}{' '}
                          <strong>{String(before.cashPercent ?? '-')}</strong>
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#007AFF]/20 dark:border-[#0A84FF]/30 bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/12 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#007AFF] dark:text-[#409CFF]">
                        {t('ค่าใหม่ (After)', 'New Value')}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <span>
                          {t('ราคา:', 'Price:')}{' '}
                          <strong className="text-[#007AFF] dark:text-[#409CFF]">
                            {formatPrice(Number(after.price) || 0)} ฿
                          </strong>
                        </span>
                        <span>
                          {t('ส่วนลด:', 'Disc:')}{' '}
                          <strong>{String(after.discount ?? '-')}</strong>
                        </span>
                        <span>
                          {t('เงินสด:', 'Cash:')}{' '}
                          <strong>{String(after.cashPercent ?? '-')}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {entry.category === 'payment_term' && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-500/20 dark:border-indigo-400/25 bg-indigo-500/[0.06] dark:bg-indigo-950/25 px-3 py-2 text-xs">
                    <span className="text-[var(--macos-text-secondary)]">
                      {t('เงื่อนไขเดิม:', 'Previous:')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--macos-surface)] border border-[var(--macos-hairline)] font-semibold text-[#1D1D1F]/85 dark:text-[#F5F5F7] line-through decoration-rose-400">
                      {String(
                        before.paymentTermLabel ||
                          formatPaymentTermDisplay(String(before.paymentTerm || ''))
                      )}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="text-[var(--macos-text-secondary)]">
                      {t('เงื่อนไขใหม่:', 'Updated:')}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-bold">
                      {String(
                        after.paymentTermLabel ||
                          formatPaymentTermDisplay(String(after.paymentTerm || ''))
                      )}
                    </span>
                  </div>
                )}

                {(entry.category === 'quotation_delete' ||
                  entry.category === 'backorder_delete') && (
                  <div className="rounded-xl border border-[#FF3B30]/20 dark:border-[#FF453A]/25 bg-[#FF3B30]/[0.06] dark:bg-[#FF453A]/[0.10] p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#D70015] dark:text-[#FF6961]">
                        {t('ข้อมูลเดิมก่อนถูกลบ (ตรวจสอบย้อนหลัง)', 'Deleted Record Snapshot')}
                      </span>
                      {hasPreview && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                          }
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold bg-[var(--macos-surface)] border border-[#FF3B30]/20 dark:border-[#FF453A]/30 text-[#D70015] dark:text-[#FF6961] hover:bg-[#FF3B30]/[0.10] dark:hover:bg-[#FF453A]/20 cursor-pointer transition-colors"
                        >
                          <span>
                            {isExpanded
                              ? t('ซ่อนรายการสินค้าเดิม', 'Hide previous items')
                              : t(
                                  `ดูรายการสินค้าเดิม (${entry.itemsPreview?.length || 0} รายการ)`,
                                  `View previous items (${entry.itemsPreview?.length || 0})`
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

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                      <div>
                        <span className="text-[#86868B] dark:text-[#98989D]">
                          {t('วันที่เอกสาร:', 'Doc Date:')}{' '}
                        </span>
                        <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {String(before.date || '-')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#86868B] dark:text-[#98989D]">
                          {t('ลูกค้า:', 'Customer:')}{' '}
                        </span>
                        <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {String(before.customerName || '-')}
                        </strong>
                        {Boolean(before.customerBranch) && (
                          <span className="block text-[10px] text-[#86868B] dark:text-[#98989D]">
                            {t('สาขา:', 'Branch:')} {String(before.customerBranch)}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[#86868B] dark:text-[#98989D]">
                          {entry.category === 'quotation_delete'
                            ? t('เงื่อนไขชำระ:', 'Payment Term:')
                            : t('เลขที่ PO:', 'PO #:' )}{' '}
                        </span>
                        <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {entry.category === 'quotation_delete'
                            ? String(
                                before.paymentTermLabel ||
                                  formatPaymentTermDisplay(String(before.paymentTerm || ''))
                              )
                            : String(before.poNumber || '-')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#86868B] dark:text-[#98989D]">
                          {t('ยอดสุทธิเดิม:', 'Grand Total:')}{' '}
                        </span>
                        <strong className="text-rose-700 dark:text-[#FF6961]">
                          {formatPrice(Number(before.grandTotal) || 0)} ฿
                        </strong>
                      </div>
                    </div>

                    {Boolean(before.note) && (
                      <div className="text-[11px] text-[#6E6E73] dark:text-[#D1D1D6]">
                        <span className="font-semibold">{t('หมายเหตุเดิม:', 'Note:')}</span>{' '}
                        {String(before.note)}
                      </div>
                    )}

                    {isExpanded && hasPreview && (
                      <div className="overflow-x-auto rounded-lg border border-[#FF3B30]/20 dark:border-[#FF453A]/25 bg-white dark:bg-[#3A3A3C]">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.11] text-[#6E6E73] dark:text-[#D1D1D6] border-b border-rose-100 dark:border-[#FF453A]/25 text-center">
                              <th className="p-2 text-center">{t('รหัส', 'Code')}</th>
                              <th className="p-2 text-center">{t('รายการสินค้า', 'Product')}</th>
                              <th className="p-2 text-center">{t('จำนวน', 'Qty')}</th>
                              <th className="p-2 text-center">{t('ราคาเดิม', 'Price')}</th>
                              <th className="p-2 text-center">{t('ส่วนลด', 'Disc')}</th>
                              <th className="p-2 text-center">{t('รวมเงิน', 'Amount')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.08] tabular-nums">
                            {entry.itemsPreview!.map((it, i) => (
                              <tr key={`${entry.id}-it-${i}`}>
                                <td className="p-2 font-mono-nums font-semibold text-[#0071E3] dark:text-[#0A84FF]">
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
