import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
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
import { SwipeableRow } from './SwipeableRow';
import {
  flattenAndSortBackorderRows,
  formatBackorderDateDisplay,
  getDayDifferenceFromToday,
  groupBackordersByCustomer,
  type FlattenedBackorderRow,
} from '../shared/backorderUtils';
import { formatPrice } from '../shared/quotationMath';
import type { BackorderRecord } from '../shared/types';

interface BackorderRecordsPageProps {
  backorders: BackorderRecord[];
  readOnly?: boolean;
  onOpenEntryPage: () => void;
  onEditBackorder: (record: BackorderRecord) => void;
  onDeleteBackorder: (record: BackorderRecord) => void;
  onStartBackorderForCustomer: (customerInfo: {
    customerId: string;
    customerName: string;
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
  onStartBackorderForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [search, setSearch] = useState('');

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
        <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-[#16325C] dark:text-sky-300 border border-sky-200 dark:border-sky-800">
          {t(`อีก ${diff} วัน`, `In ${diff}d`)}
        </span>
      );
    }
    return (
      <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
        {t(`เลยกำหนด ${Math.abs(diff)} วัน`, `${Math.abs(diff)}d overdue`)}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Header & Controls */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('ข้อมูลค้างส่ง', 'Saved Backorders')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {sortedRows.length} {t('รายการสินค้า', 'items')}
            {readOnly && ` · ${t('ดูอย่างเดียว', 'View Only')}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 2-Format View Switcher: Table vs Store Cards */}
          <div
            className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5"
            role="group"
            aria-label={t('เลือกรูปแบบการแสดงผล', 'Select display mode')}
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#16325C] dark:bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>{t('รูปแบบตาราง', 'Table View')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#16325C] dark:bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t(
            'ค้นหา รหัสลูกค้า, ชื่อร้าน, เลขที่ PO, การขนส่ง, รหัส/ชื่อสินค้า หรือวันที่...',
            'Search by Customer ID, Store Name, PO No., Shipping, Product, or Date...'
          )}
          className="w-full min-h-[44px] sm:min-h-[40px] bg-white dark:bg-[#111A29] border border-slate-300 dark:border-slate-700 rounded-lg pl-10 pr-10 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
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
          <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl py-16 text-center px-6 space-y-3">
            <Calendar className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {backorders.length === 0
                ? t('ยังไม่มีข้อมูลรายการค้างส่งในระบบ', 'No saved backorders yet')
                : t('ไม่พบรายการค้างส่งที่ตรงกับคำค้นหา', 'No backorders match your search')}
            </p>
            {backorders.length === 0 && !readOnly && (
              <button
                type="button"
                onClick={onOpenEntryPage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 text-white"
              >
                <Plus className="w-4 h-4" />
                <span>{t('บันทึกรายการค้างส่งแรก', 'Create First Backorder')}</span>
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* FORMAT 1: Table View (sorted closest to real today on top) */
          <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-700 dark:text-slate-300">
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
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedRows.map((row: FlattenedBackorderRow) => (
                    <tr
                      key={row.rowKey}
                      onClick={() => {
                        if (!readOnly) onEditBackorder(row.record);
                      }}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top ${
                        !readOnly ? 'cursor-pointer' : ''
                      }`}
                    >
                      <td className="p-3 whitespace-nowrap space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatBackorderDateDisplay(row.date, lang)}
                        </div>
                        <div>{renderRelativeDayLabel(row.date)}</div>
                      </td>
                      <td className="p-3 font-mono-nums font-semibold text-[#16325C] dark:text-sky-400 whitespace-nowrap">
                        {row.poNumber || '-'}
                      </td>
                      <td className="p-3 font-mono-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.customerId || '-'}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.customerName}
                        </div>
                        {row.customerAddress && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {row.customerAddress}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">
                        {row.customerShipping || '-'}
                      </td>
                      <td className="p-3">
                        <div className="font-mono-nums text-[11px] font-bold text-[#16325C] dark:text-sky-400">
                          {row.item.code}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {row.item.name}
                        </div>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap tabular-nums font-semibold">
                        {row.item.qty} {row.item.unit}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {formatPrice(row.lineNet)} ฿
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-300 break-words">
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
                              className="p-1.5 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50"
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
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile List inside Table View */}
            <div className="md:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-slate-200 dark:divide-slate-800">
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
                    onClick={() => {
                      if (!readOnly) onEditBackorder(row.record);
                    }}
                    className={`p-3.5 space-y-2 bg-white dark:bg-[#111A29] ${
                      !readOnly ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatBackorderDateDisplay(row.date, lang)}
                          </span>
                          {renderRelativeDayLabel(row.date)}
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {row.customerId ? `[${row.customerId}] ` : ''}
                          {row.customerName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold tabular-nums text-[#16325C] dark:text-sky-400">
                          {formatPrice(row.lineNet)} ฿
                        </div>
                        {row.poNumber && (
                          <div className="text-[11px] font-mono-nums text-slate-500">
                            PO: {row.poNumber}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-mono-nums font-semibold text-[#16325C] dark:text-sky-400 mr-1.5">
                        {row.item.code}
                      </span>
                      <span className="font-medium">{row.item.name}</span> ·{' '}
                      <span className="font-bold tabular-nums">
                        {row.item.qty} {row.item.unit}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {row.customerShipping ? `${t('ขนส่ง:', 'Ship:')} ${row.customerShipping}` : ''}
                        {row.note ? ` · ${t('หมายเหตุ:', 'Note:')} ${row.note}` : ''}
                      </span>
                      {!readOnly && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditBackorder(row.record);
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300 font-semibold"
                          >
                            {t('แก้ไข', 'Edit')}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteBackorder(row.record);
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 font-semibold"
                          >
                            {t('ลบ', 'Delete')}
                          </button>
                        </div>
                      )}
                    </div>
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
                className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                {/* Store Card Header (Only the 4 customer fields + date/total + quick add) */}
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {group.customerId && (
                          <span className="text-xs font-mono-nums font-bold px-2 py-0.5 rounded bg-[#16325C] dark:bg-sky-700 text-white">
                            {group.customerId}
                          </span>
                        )}
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                          {group.customerName}
                        </h3>
                      </div>
                      {group.customerAddress && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                          <span>{group.customerAddress}</span>
                        </div>
                      )}
                      {group.customerShipping && (
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          <Truck className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span>
                            {t('การขนส่ง:', 'Shipping:')}{' '}
                            <strong className="font-semibold">{group.customerShipping}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div>{renderRelativeDayLabel(group.closestDate)}</div>
                      <div className="text-sm font-bold tabular-nums text-[#16325C] dark:text-sky-400">
                        {formatPrice(group.totalAmount)} ฿
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {group.totalItems} {t('รายการ', 'items')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('ใกล้วันจริงที่สุด:', 'Closest date:')}{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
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
                            customerAddress: group.customerAddress,
                            customerShipping: group.customerShipping,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('เพิ่มรายการร้านนี้', 'Add Item for Store')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Store Items List (Sorted closest to today at top, supports multiple dates) */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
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
                      <div className="p-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 bg-white dark:bg-[#111A29]">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatBackorderDateDisplay(row.date, lang)}
                            </span>
                            {renderRelativeDayLabel(row.date)}
                            {row.poNumber && (
                              <span className="text-[11px] font-mono-nums font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                PO: {row.poNumber}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-900 dark:text-slate-100">
                            <span className="font-mono-nums font-bold text-[#16325C] dark:text-sky-400 mr-1.5">
                              {row.item.code}
                            </span>
                            <span className="font-medium">{row.item.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-300">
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
                          <div className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatPrice(row.lineNet)} ฿
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditBackorder(row.record)}
                                aria-label={t('แก้ไขรายการ', 'Edit backorder')}
                                title={t('แก้ไขรายการ', 'Edit')}
                                className="p-1.5 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBackorder(row.record)}
                                aria-label={t('ลบรายการ', 'Delete backorder')}
                                title={t('ลบรายการ', 'Delete')}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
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
    </div>
  );
};
