import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Edit3,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  Plus,
  Search,
  Table2,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import { SwipeableRow } from './SwipeableRow';
import {
  flattenAndSortBackorderRows,
  formatBackorderDateDisplay,
  getDayDifferenceFromToday,
  groupBackordersByCustomer,
  type FlattenedBackorderRow,
} from '../shared/backorderUtils';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { calculateQuotationLine, formatPrice } from '../shared/quotationMath';
import type { BackorderRecord } from '../shared/types';

interface BackorderRecordsPageProps {
  backorders: BackorderRecord[];
  readOnly?: boolean;
  onOpenEntryPage: () => void;
  onEditBackorder: (record: BackorderRecord) => void;
  onDeleteBackorder: (record: BackorderRecord) => void;
  onUpdateBackorderImages?: (record: BackorderRecord, images: string[]) => Promise<void> | void;
  onStartBackorderForCustomer: (customerInfo: {
    customerId: string;
    customerName: string;
    customerBranch?: string;
    customerAddress: string;
    customerShipping: string;
  }) => void;
}

type ViewMode = 'table' | 'cards';

export const BackorderRecordsPage: React.FC<BackorderRecordsPageProps> = ({
  backorders,
  readOnly = false,
  onOpenEntryPage,
  onEditBackorder,
  onDeleteBackorder,
  onUpdateBackorderImages,
  onStartBackorderForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [search, setSearch] = useState('');
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);

  const detailRecord = useMemo(
    () => (detailRecordId ? backorders.find((b) => b.id === detailRecordId) || null : null),
    [backorders, detailRecordId]
  );

  const openDetailModal = (record: BackorderRecord) => {
    setDetailRecordId(record.id);
  };

  const closeDetailModal = () => {
    setDetailRecordId(null);
  };

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);

  useBackHandler(Boolean(detailRecord), closeDetailModal);

  useEffect(() => {
    if (!detailRecord) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (detailDialogRef.current && !isTopmostDialog(detailDialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        closeDetailModal();
      } else if (shouldTriggerDialogEnter(e)) {
        e.preventDefault();
        e.stopPropagation();
        closeDetailModal();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [detailRecord]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const referenceDate = useMemo(() => new Date(), [backorders]);

  const deferredSearch = useDeferredValue(search);

  const filteredRecords = useMemo(() => {
    const kw = deferredSearch.toLowerCase().trim();
    if (!kw) return backorders;
    return backorders.filter((rec) => {
      if (
        rec.id.toLowerCase().includes(kw) ||
        rec.customerId.toLowerCase().includes(kw) ||
        rec.customerName.toLowerCase().includes(kw) ||
        (rec.customerBranch || '').toLowerCase().includes(kw) ||
        rec.customerAddress.toLowerCase().includes(kw) ||
        rec.customerShipping.toLowerCase().includes(kw) ||
        rec.poNumber.toLowerCase().includes(kw) ||
        rec.note.toLowerCase().includes(kw) ||
        rec.date.toLowerCase().includes(kw)
      ) {
        return true;
      }
      return (rec.items || []).some(
        (it) =>
          it.code.toLowerCase().includes(kw) ||
          it.name.toLowerCase().includes(kw) ||
          (it.deliveryDate || '').toLowerCase().includes(kw)
      );
    });
  }, [backorders, deferredSearch]);

  // If user searches by item code/name or date, also refine rows in table/cards so matching items shine,
  // while keeping full store matches when store/PO matches.
  const sortedRows = useMemo(() => {
    const kw = deferredSearch.toLowerCase().trim();
    const rows = flattenAndSortBackorderRows(filteredRecords, referenceDate);
    if (!kw) return rows;
    const itemFiltered = rows.filter((r) => {
      const recordLevelMatch =
        r.recordId.toLowerCase().includes(kw) ||
        r.customerId.toLowerCase().includes(kw) ||
        r.customerName.toLowerCase().includes(kw) ||
        (r.customerBranch || '').toLowerCase().includes(kw) ||
        r.customerAddress.toLowerCase().includes(kw) ||
        r.customerShipping.toLowerCase().includes(kw) ||
        r.poNumber.toLowerCase().includes(kw) ||
        r.note.toLowerCase().includes(kw) ||
        r.recordDate.toLowerCase().includes(kw);
      if (recordLevelMatch) return true;
      return (
        r.item.code.toLowerCase().includes(kw) ||
        r.item.name.toLowerCase().includes(kw) ||
        r.date.toLowerCase().includes(kw)
      );
    });
    return itemFiltered;
  }, [filteredRecords, deferredSearch, referenceDate]);

  const storeGroups = useMemo(
    () => groupBackordersByCustomer(filteredRecords, referenceDate),
    [filteredRecords, referenceDate]
  );

  const renderRelativeDayLabel = (dateStr: string) => {
    const diff = getDayDifferenceFromToday(dateStr, referenceDate);
    if (diff === null) return null;
    if (diff === 0) {
      return (
        <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          {t('วันนี้', 'Today')}
        </span>
      );
    }
    if (diff > 0) {
      return (
        <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-50 dark:bg-[#0A84FF]/18 text-[#0071E3] dark:text-[#409CFF] border border-sky-200 dark:border-[#0A84FF]/30">
          {t(`อีก ${diff} วัน`, `In ${diff}d`)}
        </span>
      );
    }
    return (
      <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FF3B30]/[0.08] dark:bg-[#FF453A]/[0.14] text-rose-700 dark:text-[#FF6961] border border-[#FF3B30]/20 dark:border-[#FF453A]/30">
        {t(`เลยกำหนด ${Math.abs(diff)} วัน`, `${Math.abs(diff)}d overdue`)}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Header & Controls */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {t('ข้อมูลค้างส่ง', 'Saved Backorders')}
          </h2>
          <p className="text-xs sm:text-sm text-[#6E6E73] dark:text-[#98989D]">
            {sortedRows.length} {t('รายการสินค้า', 'items')}
            {readOnly && ` · ${t('ดูอย่างเดียว', 'View Only')}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 2-Format View Switcher: Table vs Store Cards */}
          <div
            className="inline-flex rounded-full border border-black/[0.14] dark:border-white/[0.12] bg-white dark:bg-[#2C2C2E] p-0.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
            role="group"
            aria-label={t('เลือกรูปแบบการแสดงผล', 'Select display mode')}
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#0071E3] dark:bg-[#0A84FF] text-white shadow-xs'
                  : 'text-[#48484A] dark:text-[#D1D1D6] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>{t('รูปแบบตาราง', 'Table View')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#0071E3] dark:bg-[#0A84FF] text-white shadow-xs'
                  : 'text-[#48484A] dark:text-[#D1D1D6] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('จัดกลุ่มตามร้านค้า', 'Store Cards')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="shrink-0 relative">
        <Search className="w-4 h-4 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          data-search-input="true"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (isImeComposingEvent(e)) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              if (search) setSearch('');
              else e.currentTarget.blur();
            } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
              if (viewMode === 'table' && sortedRows.length > 0) {
                e.preventDefault();
                focusRow(0);
              }
            }
          }}
          placeholder={t(
            'ค้นหา รหัสลูกค้า, ชื่อร้าน, สาขา, เลขที่ PO, การขนส่ง, รหัส/ชื่อสินค้า หรือวันที่...',
            'Search by Customer ID, Store Name, Branch, PO No., Shipping, Product, or Date...'
          )}
          className="w-full min-h-[44px] sm:min-h-[40px] bg-white dark:bg-[#2C2C2E] border border-black/[0.15] dark:border-white/[0.12] rounded-full pl-10 pr-10 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#86868B] hover:text-[#6E6E73] dark:hover:text-[#F5F5F7] rounded-full hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] transition-colors"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Content Area */}
      <div
        className={
          viewMode === 'table' && sortedRows.length > 0
            ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
            : 'flex-1 min-h-0 overflow-y-auto scroll-touch pr-0.5 sm:pr-1 pb-4'
        }
      >
        {sortedRows.length === 0 ? (
          <div className="bg-white dark:bg-[#2C2C2E] border border-black/[0.13] dark:border-white/[0.08] rounded-2xl py-16 text-center px-6 space-y-3 shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
            <Calendar className="w-10 h-10 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm font-medium text-[#86868B] dark:text-[#98989D]">
              {backorders.length === 0
                ? t('ยังไม่มีข้อมูลรายการค้างส่งในระบบ', 'No saved backorders yet')
                : t('ไม่พบรายการค้างส่งที่ตรงกับคำค้นหา', 'No backorders match your search')}
            </p>
            {backorders.length === 0 && !readOnly && (
              <button
                type="button"
                onClick={onOpenEntryPage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] text-white"
              >
                <Plus className="w-4 h-4" />
                <span>{t('บันทึกรายการค้างส่งแรก', 'Create First Backorder')}</span>
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* FORMAT 1: Table View (sorted closest to real today on top) */
          <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#2C2C2E] border border-black/[0.13] dark:border-white/[0.08] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05)] overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden lg:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F2F2F7] dark:bg-[#2C2C2E] border-b border-black/[0.12] dark:border-white/[0.08] font-bold text-[#1D1D1F] dark:text-[#D1D1D6]">
                    <th className="p-3 whitespace-nowrap">{t('วันที่', 'Date')}</th>
                    <th className="p-3 whitespace-nowrap">{t('เลขที่ PO', 'PO No.')}</th>
                    <th className="p-3 whitespace-nowrap">{t('รหัสลูกค้า', 'Cust ID')}</th>
                    <th className="p-3 min-w-[160px]">{t('ชื่อลูกค้า', 'Customer Name')}</th>
                    <th className="p-3 min-w-[130px]">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="p-3 min-w-[200px]">{t('สินค้า', 'Product')}</th>
                    <th className="p-3 text-center whitespace-nowrap">{t('จำนวน', 'Qty')}</th>
                    <th className="p-3 text-right whitespace-nowrap">{t('ยอดสุทธิ', 'Amount')}</th>
                    <th className="p-3 min-w-[120px]">{t('หมายเหตุ', 'Note')}</th>
                    {!readOnly && (
                      <th className="p-3 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.08] dark:divide-white/[0.08]">
                  {sortedRows.map((row: FlattenedBackorderRow, rowIdx) => {
                    const imgCount = row.record.images?.length || 0;
                    return (
                    <tr
                      key={row.rowKey}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (isImeComposingEvent(e)) return;
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (rowIdx < sortedRows.length - 1) focusRow(rowIdx + 1);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (rowIdx === 0) searchInputRef.current?.focus();
                          else focusRow(rowIdx - 1);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          openDetailModal(row.record);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          searchInputRef.current?.focus();
                        }
                      }}
                      onClick={() => openDetailModal(row.record)}
                      className="hover:bg-[#F5F5F7]/70 dark:hover:bg-white/[0.05] align-top cursor-pointer focus:outline-none focus-visible:bg-sky-50/70 dark:focus-visible:bg-sky-950/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0071E3] dark:focus-visible:ring-[#0A84FF]"
                    >
                      <td className="p-3 whitespace-nowrap space-y-1">
                        <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                          {formatBackorderDateDisplay(row.date, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderRelativeDayLabel(row.date)}
                          {imgCount > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#3A3A3C] text-[#0071E3] dark:text-[#409CFF] border border-black/[0.07] dark:border-white/[0.10]"
                              title={t(`มีรูปภาพ ${imgCount} รูป`, `${imgCount} image(s)`)}
                            >
                              <ImageIcon className="w-3 h-3" />
                              {imgCount}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-mono-nums font-semibold text-[#0071E3] dark:text-[#0A84FF] whitespace-nowrap">
                        {row.poNumber || '-'}
                      </td>
                      <td className="p-3 font-mono-nums text-[#1D1D1F]/85 dark:text-[#D1D1D6] whitespace-nowrap">
                        {row.customerId || '-'}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {row.customerName}
                        </div>
                        {row.customerBranch && (
                          <div className="text-[11px] font-medium text-[#0071E3] dark:text-[#0A84FF] mt-0.5">
                            {t('สาขา:', 'Branch:')} {row.customerBranch}
                          </div>
                        )}
                        {row.customerAddress && (
                          <div className="text-[11px] text-[#86868B] dark:text-[#98989D] line-clamp-2 mt-0.5">
                            {row.customerAddress}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                        {row.customerShipping || '-'}
                      </td>
                      <td className="p-3">
                        <div className="font-mono-nums text-[11px] font-bold text-[#0071E3] dark:text-[#0A84FF]">
                          {row.item.code}
                        </div>
                        <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {row.item.name}
                        </div>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap tabular-nums font-semibold">
                        {row.item.qty} {row.item.unit}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap tabular-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {formatPrice(row.lineNet)} ฿
                      </td>
                      <td className="p-3 text-[#6E6E73] dark:text-[#D1D1D6] break-words">
                        {row.note || row.item.note || '-'}
                      </td>
                      {!readOnly && (
                        <td className="p-3 whitespace-nowrap text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditBackorder(row.record);
                              }}
                              aria-label={t(`แก้ไข ${row.customerName}`, `Edit ${row.customerName}`)}
                              title={t('แก้ไขรายการ', 'Edit')}
                              className="p-1.5 rounded-lg text-[#0071E3] dark:text-[#0A84FF] hover:bg-sky-50 dark:hover:bg-sky-950/50"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteBackorder(row.record);
                              }}
                              aria-label={t(`ลบ ${row.customerName}`, `Delete ${row.customerName}`)}
                              title={t('ลบรายการ', 'Delete')}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-[#FF3B30]/[0.08] dark:hover:bg-[#FF453A]/18"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet List inside Table View */}
            <div className="lg:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-black/[0.08] dark:divide-white/[0.08]">
              {sortedRows.map((row) => (
                <SwipeableRow
                  key={row.rowKey}
                  actions={
                    readOnly
                      ? []
                      : [
                          {
                            label: t('แก้ไข', 'Edit'),
                            icon: <Edit3 className="w-4 h-4" />,
                            tone: 'primary',
                            onClick: () => onEditBackorder(row.record),
                          },
                          {
                            label: t('ลบ', 'Delete'),
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger',
                            onClick: () => onDeleteBackorder(row.record),
                          },
                        ]
                  }
                >
                  <div
                    onClick={() => openDetailModal(row.record)}
                    className="p-3.5 space-y-2 bg-white dark:bg-[#2C2C2E] cursor-pointer hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                            {formatBackorderDateDisplay(row.date, lang)}
                          </span>
                          {renderRelativeDayLabel(row.date)}
                          {(row.record.images?.length || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#3A3A3C] text-[#0071E3] dark:text-[#409CFF] border border-black/[0.07] dark:border-white/[0.10]">
                              <ImageIcon className="w-3 h-3" />
                              {row.record.images?.length}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {row.customerId ? `[${row.customerId}] ` : ''}
                          {row.customerName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold tabular-nums text-[#0071E3] dark:text-[#0A84FF]">
                          {formatPrice(row.lineNet)} ฿
                        </div>
                        {row.poNumber && (
                          <div className="text-[11px] font-mono-nums text-[#86868B]">
                            PO: {row.poNumber}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                      <span className="font-mono-nums font-semibold text-[#0071E3] dark:text-[#0A84FF] mr-1.5">
                        {row.item.code}
                      </span>
                      <span className="font-medium">{row.item.name}</span> ·{' '}
                      <span className="font-bold tabular-nums">
                        {row.item.qty} {row.item.unit}
                      </span>
                    </div>
                    {(row.customerShipping || row.note) && (
                      <div className="pt-0.5 text-[11px] text-[#86868B] dark:text-[#98989D] truncate">
                        {row.customerShipping ? `${t('ขนส่ง:', 'Ship:')} ${row.customerShipping}` : ''}
                        {row.customerShipping && row.note ? ' · ' : ''}
                        {row.note ? `${t('หมายเหตุ:', 'Note:')} ${row.note}` : ''}
                      </div>
                    )}
                  </div>
                </SwipeableRow>
              ))}
            </div>
          </div>
        ) : (
          /* FORMAT 2: Store Cards View (grouped by store, sorted closest to today) */
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {storeGroups.map((group) => (
              <div
                key={group.storeKey}
                className="bg-white dark:bg-[#2C2C2E] border border-black/[0.13] dark:border-white/[0.08] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05)] overflow-hidden flex flex-col"
              >
                {/* Store Card Header (Only the 4 customer fields + date/total + quick add) */}
                <div className="p-4 border-b border-black/[0.10] dark:border-white/[0.08] bg-[#F2F2F7]/85 dark:bg-[#1C1C1E]/55 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {group.customerId && (
                          <span className="text-xs font-mono-nums font-bold px-2 py-0.5 rounded bg-[#0071E3] dark:bg-sky-700 text-white">
                            {group.customerId}
                          </span>
                        )}
                        <h3 className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          {group.customerName}
                        </h3>
                      </div>
                      {group.customerBranch && (
                        <div className="mt-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">
                          {t('สาขา:', 'Branch:')} {group.customerBranch}
                        </div>
                      )}
                      {group.customerAddress && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#86868B]" />
                          <span>{group.customerAddress}</span>
                        </div>
                      )}
                      {group.customerShipping && (
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#D1D1D6]">
                          <Truck className="w-3.5 h-3.5 shrink-0 text-[#86868B]" />
                          <span>
                            {t('การขนส่ง:', 'Shipping:')}{' '}
                            <strong className="font-semibold">{group.customerShipping}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div>{renderRelativeDayLabel(group.closestDate)}</div>
                      <div className="text-sm font-bold tabular-nums text-[#0071E3] dark:text-[#0A84FF]">
                        {formatPrice(group.totalAmount)} ฿
                      </div>
                      <div className="text-[11px] text-[#86868B] dark:text-[#98989D] tabular-nums">
                        {group.totalItems} {t('รายการ', 'items')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#86868B] dark:text-[#98989D]">
                      {t('ใกล้วันจริงที่สุด:', 'Closest date:')}{' '}
                      <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {formatBackorderDateDisplay(group.closestDate, lang)}
                      </strong>
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartBackorderForCustomer({
                            customerId: group.customerId,
                            customerName: group.customerName,
                            customerBranch: group.customerBranch,
                            customerAddress: group.customerAddress,
                            customerShipping: group.customerShipping,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('เพิ่มรายการร้านนี้', 'Add Item for Store')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Store Items List (Sorted closest to today at top, supports multiple dates) */}
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.08] flex-1">
                  {group.rows.map((row) => (
                    <SwipeableRow
                      key={row.rowKey}
                      actions={
                        readOnly
                          ? []
                          : [
                              {
                                label: t('แก้ไข', 'Edit'),
                                icon: <Edit3 className="w-4 h-4" />,
                                tone: 'primary',
                                onClick: () => onEditBackorder(row.record),
                              },
                              {
                                label: t('ลบ', 'Delete'),
                                icon: <Trash2 className="w-4 h-4" />,
                                tone: 'danger',
                                onClick: () => onDeleteBackorder(row.record),
                              },
                            ]
                      }
                    >
                      <div
                        onClick={() => openDetailModal(row.record)}
                        className="p-3.5 flex items-start justify-between gap-3 hover:bg-[#F5F5F7]/70 dark:hover:bg-white/[0.05] bg-white dark:bg-[#2C2C2E] cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                              {formatBackorderDateDisplay(row.date, lang)}
                            </span>
                            {renderRelativeDayLabel(row.date)}
                            {(row.record.images?.length || 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#3A3A3C] text-[#0071E3] dark:text-[#409CFF] border border-black/[0.07] dark:border-white/[0.10]">
                                <ImageIcon className="w-3 h-3" />
                                {row.record.images?.length}
                              </span>
                            )}
                            {row.poNumber && (
                              <span className="text-[11px] font-mono-nums font-semibold px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#3A3A3C] text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                                PO: {row.poNumber}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
                            <span className="font-mono-nums font-bold text-[#0071E3] dark:text-[#0A84FF] mr-1.5">
                              {row.item.code}
                            </span>
                            <span className="font-medium">{row.item.name}</span>
                          </div>
                          <div className="text-[11px] text-[#86868B] dark:text-[#98989D] flex flex-wrap gap-x-3 gap-y-0.5">
                            <span className="tabular-nums font-semibold text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                              {row.item.qty} {row.item.unit}
                            </span>
                            {row.customerShipping && (
                              <span>
                                {t('ขนส่ง:', 'Ship:')} {row.customerShipping}
                              </span>
                            )}
                            {(row.note || (row.item.note && row.item.note !== '-')) && (
                              <span>
                                {t('หมายเหตุ:', 'Note:')} {row.note || row.item.note}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-1.5">
                          <div className="text-xs font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {formatPrice(row.lineNet)} ฿
                          </div>
                          {!readOnly && (
                            <div className="hidden lg:flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditBackorder(row.record);
                                }}
                                aria-label={t('แก้ไขรายการ', 'Edit backorder')}
                                title={t('แก้ไขรายการ', 'Edit')}
                                className="p-1.5 rounded-lg text-[#0071E3] dark:text-[#0A84FF] hover:bg-sky-50 dark:hover:bg-sky-950/50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteBackorder(row.record);
                                }}
                                aria-label={t('ลบรายการ', 'Delete backorder')}
                                title={t('ลบรายการ', 'Delete')}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-[#FF3B30]/[0.08] dark:hover:bg-[#FF453A]/18"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </SwipeableRow>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Backorder Detail & Image Viewer Modal */}
      {detailRecord &&
        createPortal(
          <div
            ref={detailDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดค้างส่งและรูปภาพ', 'Backorder Details & Images')}
            onClick={closeDetailModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#2C2C2E] border border-black/[0.07] dark:border-white/[0.08] rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              {/* Modal Header */}
              <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {detailRecord.customerId ? `[${detailRecord.customerId}] ` : ''}
                    {detailRecord.customerName}
                  </h3>
                  <div className="text-[11px] text-[#86868B] dark:text-[#98989D] flex flex-wrap items-center gap-2 mt-0.5">
                    <span className="font-mono-nums">{detailRecord.id}</span>
                    {detailRecord.poNumber && (
                      <span className="font-mono-nums">· PO: {detailRecord.poNumber}</span>
                    )}
                    <span className="tabular-nums">
                      · {formatBackorderDateDisplay(detailRecord.date, lang)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  aria-label={t('ปิด', 'Close')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#86868B] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-0 overflow-y-auto scroll-touch p-4 sm:p-5 space-y-4">
                {/* Record Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-black/[0.07] dark:border-white/[0.08] p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#86868B] dark:text-[#98989D]">
                      {t('ข้อมูลลูกค้า', 'Customer Information')}
                    </div>
                    <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {detailRecord.customerName}
                    </div>
                    {detailRecord.customerBranch && (
                      <div className="text-[#0071E3] dark:text-[#0A84FF] font-medium">
                        {t('สาขา:', 'Branch:')} {detailRecord.customerBranch}
                      </div>
                    )}
                    {detailRecord.customerAddress && (
                      <div className="text-[#6E6E73] dark:text-[#D1D1D6] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#86868B]" />
                        <span>{detailRecord.customerAddress}</span>
                      </div>
                    )}
                    {detailRecord.customerShipping && (
                      <div className="text-[#6E6E73] dark:text-[#D1D1D6] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 shrink-0 text-[#86868B]" />
                        <span>{detailRecord.customerShipping}</span>
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-black/[0.07] dark:border-white/[0.08] p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#86868B] dark:text-[#98989D]">
                      {t('รายละเอียดค้างส่ง', 'Backorder Details')}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#86868B]">{t('วันที่:', 'Date:')}</span>
                      <span className="font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {formatBackorderDateDisplay(detailRecord.date, lang)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#86868B]">{t('เลขที่ PO:', 'PO No.:')}</span>
                      <span className="font-mono-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {detailRecord.poNumber || '-'}
                      </span>
                    </div>
                    {detailRecord.note && (
                      <div className="pt-1 border-t border-black/[0.05] dark:border-white/[0.08] text-[#6E6E73] dark:text-[#D1D1D6]">
                        <span className="font-semibold">{t('หมายเหตุ:', 'Note:')}</span>{' '}
                        {detailRecord.note}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#F5F5F7] dark:bg-[#2C2C2E] border-b border-black/[0.07] dark:border-white/[0.08] text-xs font-bold text-[#1D1D1F]/85 dark:text-[#F5F5F7]">
                    {t('รายการสินค้าค้างส่ง', 'Backorder Items')} ({detailRecord.items?.length || 0})
                  </div>
                  <div className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                    {(detailRecord.items || []).map((item, idx) => {
                      const calc = calculateQuotationLine(item);
                      return (
                        <div
                          key={item.id || `${idx}-${item.code}`}
                          className="p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              <span className="font-mono-nums font-bold text-[#0071E3] dark:text-[#0A84FF] mr-1.5">
                                {item.code || `#${idx + 1}`}
                              </span>
                              {item.name}
                            </div>
                            <div className="text-[11px] text-[#86868B] dark:text-[#98989D] flex flex-wrap gap-x-2.5 gap-y-0.5">
                              <span className="tabular-nums font-semibold">
                                {item.qty} {item.unit}
                              </span>
                              {item.deliveryDate && (
                                <span className="tabular-nums">
                                  {t('ส่ง:', 'Due:')} {formatBackorderDateDisplay(item.deliveryDate, lang)}
                                </span>
                              )}
                              {item.note && item.note !== '-' && <span>{item.note}</span>}
                            </div>
                          </div>
                          <div className="shrink-0 font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {formatPrice(calc.lineTotal)} ฿
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="px-3.5 py-2.5 bg-[#F5F5F7] dark:bg-[#2C2C2E]/75 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                      {t('ยอดรวมสุทธิ', 'Grand Total')}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-[#0071E3] dark:text-[#0A84FF]">
                      {formatPrice(detailRecord.grandTotal)} ฿
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-black/[0.07] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#2C2C2E]/75 flex flex-wrap items-center justify-between gap-2">
                {!readOnly ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailRecord;
                        closeDetailModal();
                        onEditBackorder(target);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('แก้ไขรายการ', 'Edit Backorder')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailRecord;
                        closeDetailModal();
                        onDeleteBackorder(target);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#FF3B30]/[0.08] hover:bg-[#FF3B30]/[0.14] dark:bg-[#FF453A]/[0.14] dark:hover:bg-rose-950 text-[#FF3B30] dark:text-[#FF453A] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('ลบ', 'Delete')}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-[#86868B]">{t('ดูอย่างเดียว', 'View Only')}</span>
                )}
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold border border-black/[0.10] dark:border-white/[0.10] bg-white dark:bg-[#3A3A3C] text-[#1D1D1F]/85 dark:text-[#F5F5F7] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] cursor-pointer"
                >
                  {t('ปิด', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
