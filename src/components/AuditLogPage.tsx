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
} from '../shared/auditLog';
import { getLocale } from '../shared/i18n';
import { isImeComposingEvent } from '../shared/keyboardNav';
import { formatPrice } from '../shared/quotationMath';
import type { AuditLogCategory, AuditLogEntry } from '../shared/types';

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
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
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
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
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
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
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
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#16325C] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {t('ประวัติการแก้ไข', 'Audit Log & Edit History')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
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
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t('รีเฟรชประวัติ', 'Refresh')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {filterButtons.map((btn) => {
            const active = category === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setCategory(btn.key)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#16325C] text-white'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {counts[btn.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            data-search-input="true"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (isImeComposingEvent(e)) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                if (query) {
                  setQuery('');
                } else {
                  e.currentTarget.blur();
                }
              } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
                if (filtered.length > 0) {
                  e.preventDefault();
                  focusEntry(0);
                }
              }
            }}
            placeholder={t(
              'ค้นหาผู้แก้ไข, รหัสสินค้า, ชื่อลูกค้า, เลขใบเสนอราคา, PO... (กด F)',
              'Search actor, product code, customer, quote #, PO... (Press F)'
            )}
            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-9 pr-9 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Log Entries */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl py-12 px-4 text-center space-y-1.5">
          <ShieldCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {auditLogs.length === 0
              ? t('ยังไม่มีประวัติการแก้ไขในระบบ', 'No audit log entries recorded yet')
              : t('ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา', 'No matching audit entries found')}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {t(
              'ระบบจะบันทึกอัตโนมัติเมื่อมีการแก้ราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง',
              'Entries are logged automatically on product price edits, payment term updates, and quotation/backorder deletions.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((entry, idx) => {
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
                    if (idx < filtered.length - 1) focusEntry(idx + 1);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (idx === 0) searchInputRef.current?.focus();
                    else focusEntry(idx - 1);
                  } else if (e.key === 'Enter' && hasPreview) {
                    e.preventDefault();
                    setExpandedId((prev) => (prev === entry.id ? null : entry.id));
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    if (isExpanded) setExpandedId(null);
                    else searchInputRef.current?.focus();
                  }
                }}
                className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400"
              >
                {/* Top Meta Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {renderCategoryBadge(entry.category)}
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                      {entry.targetLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                      <UserCheck className="w-3.5 h-3.5 text-[#16325C] dark:text-sky-400" />
                      {entry.actorName}
                      {entry.actorName !== entry.actorUsername ? ` (@${entry.actorUsername})` : ''}
                      <span className="text-[10px] font-medium text-slate-400">
                        · {entry.actorRole}
                      </span>
                    </span>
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
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Human Summary */}
                <div className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                  {entry.summary}
                </div>

                {/* Before / After Comparison Box */}
                {entry.category === 'product_price' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('ค่าเดิม (Before)', 'Previous Value')}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-700 dark:text-slate-300">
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
                    <div className="rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#16325C] dark:text-sky-300">
                        {t('ค่าใหม่ (After)', 'New Value')}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-900 dark:text-slate-100">
                        <span>
                          {t('ราคา:', 'Price:')}{' '}
                          <strong className="text-[#16325C] dark:text-sky-300">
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
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/25 px-3 py-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('เงื่อนไขเดิม:', 'Previous:')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 line-through decoration-rose-400">
                      {String(
                        before.paymentTermLabel ||
                          formatPaymentTermDisplay(String(before.paymentTerm || ''))
                      )}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('เงื่อนไขใหม่:', 'Updated:')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold">
                      {String(
                        after.paymentTermLabel ||
                          formatPaymentTermDisplay(String(after.paymentTerm || ''))
                      )}
                    </span>
                  </div>
                )}

                {(entry.category === 'quotation_delete' ||
                  entry.category === 'backorder_delete') && (
                  <div className="rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/25 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                        {t('ข้อมูลเดิมก่อนถูกลบ (ตรวจสอบย้อนหลัง)', 'Deleted Record Snapshot')}
                      </span>
                      {hasPreview && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId((prev) => (prev === entry.id ? null : entry.id))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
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
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('วันที่เอกสาร:', 'Doc Date:')}{' '}
                        </span>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {String(before.date || '-')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('ลูกค้า:', 'Customer:')}{' '}
                        </span>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {String(before.customerName || '-')}
                        </strong>
                        {Boolean(before.customerBranch) && (
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                            {t('สาขา:', 'Branch:')} {String(before.customerBranch)}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {entry.category === 'quotation_delete'
                            ? t('เงื่อนไขชำระ:', 'Payment Term:')
                            : t('เลขที่ PO:', 'PO #:' )}{' '}
                        </span>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {entry.category === 'quotation_delete'
                            ? String(
                                before.paymentTermLabel ||
                                  formatPaymentTermDisplay(String(before.paymentTerm || ''))
                              )
                            : String(before.poNumber || '-')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('ยอดสุทธิเดิม:', 'Grand Total:')}{' '}
                        </span>
                        <strong className="text-rose-700 dark:text-rose-300">
                          {formatPrice(Number(before.grandTotal) || 0)} ฿
                        </strong>
                      </div>
                    </div>

                    {Boolean(before.note) && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">{t('หมายเหตุเดิม:', 'Note:')}</span>{' '}
                        {String(before.note)}
                      </div>
                    )}

                    {isExpanded && hasPreview && (
                      <div className="overflow-x-auto rounded-lg border border-rose-200/70 dark:border-rose-900/50 bg-white dark:bg-[#0B111B]">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-rose-50/80 dark:bg-rose-950/30 text-slate-600 dark:text-slate-300 border-b border-rose-100 dark:border-rose-900/50">
                              <th className="p-2">{t('รหัส', 'Code')}</th>
                              <th className="p-2">{t('รายการสินค้า', 'Product')}</th>
                              <th className="p-2 text-right">{t('จำนวน', 'Qty')}</th>
                              <th className="p-2 text-right">{t('ราคาเดิม', 'Price')}</th>
                              <th className="p-2 text-center">{t('ส่วนลด', 'Disc')}</th>
                              <th className="p-2 text-right">{t('รวมเงิน', 'Amount')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                            {entry.itemsPreview!.map((it, i) => (
                              <tr key={`${entry.id}-it-${i}`}>
                                <td className="p-2 font-mono-nums font-semibold text-[#16325C] dark:text-sky-400">
                                  {it.code}
                                </td>
                                <td className="p-2 text-slate-800 dark:text-slate-200">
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
    </div>
  );
};
