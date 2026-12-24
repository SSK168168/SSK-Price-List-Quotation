import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Copy,
  Eye,
  FileImage,
  Lock,
  PackagePlus,
  Pencil,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  buildQuotationExportTitle,
  printWithQuotationTitle,
} from '../shared/exportImage';
import {
  isImeComposingEvent,
  isTopmostDialog,
  moveListIndex,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import { paginateItems } from '../shared/pagination';
import type { SelectedCopyItem } from '../shared/quotationHistoryHelpers';
import { formatPrice } from '../shared/quotationMath';
import { sortQuotationsForHistory } from '../shared/quotationSort';
import type { QuotationRecord, UserRole } from '../shared/types';
import { PaginationBar } from './PaginationBar';
import { QuotationA4Sheet } from './QuotationA4Sheet';
import { QuoteCopySelectModal, type QuoteCopyMode } from './QuoteCopySelectModal';
import { ResponsiveA4Preview } from './ResponsiveA4Preview';
import { SaveImageModal } from './SaveImageModal';
import { SwipeableRow } from './SwipeableRow';
import { useBackHandler } from '../hooks/useBackHandler';

interface HistoryPageProps {
  quotations: QuotationRecord[];
  userRole: UserRole;
  canConvertToBackorder?: boolean;
  onEditQuotation: (record: QuotationRecord) => void;
  onDuplicateQuotation?: (
    record: QuotationRecord,
    selectedItems: SelectedCopyItem[]
  ) => void;
  onConvertToBackorder?: (
    record: QuotationRecord,
    selectedItems: SelectedCopyItem[],
    meta: { poNumber: string; date: string }
  ) => void;
  onDeleteQuotation: (record: QuotationRecord) => void;
  onAlert?: (
    title: string,
    message: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  quotations,
  userRole,
  canConvertToBackorder = false,
  onEditQuotation,
  onDuplicateQuotation,
  onConvertToBackorder,
  onDeleteQuotation,
  onAlert,
}) => {
  const { t, lang } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [previewRecord, setPreviewRecord] = useState<QuotationRecord | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [copyModalState, setCopyModalState] = useState<{
    mode: QuoteCopyMode;
    record: QuotationRecord;
  } | null>(null);

  useBackHandler(Boolean(previewRecord), () => setPreviewRecord(null));
  useBackHandler(exportModalOpen, () => setExportModalOpen(false));
  useBackHandler(Boolean(copyModalState), () => setCopyModalState(null));

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const canDelete = userRole === 'Super Admin' || userRole === 'Admin';

  const sortedQuotations = useMemo(
    () => sortQuotationsForHistory(quotations, 'newest'),
    [quotations]
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filtered = useMemo(() => {
    const kw = deferredSearchQuery.toLowerCase().trim();
    if (!kw) return sortedQuotations;
    return sortedQuotations.filter(
      (q) =>
        q.quoteNumber.toLowerCase().includes(kw) ||
        q.customerName.toLowerCase().includes(kw) ||
        (q.customerBranch || '').toLowerCase().includes(kw) ||
        q.customerId.toLowerCase().includes(kw) ||
        (q.salesContact || '').toLowerCase().includes(kw) ||
        (q.salesPhone || '').toLowerCase().includes(kw) ||
        (q.internalNote || '').toLowerCase().includes(kw)
    );
  }, [sortedQuotations, deferredSearchQuery]);

  const { pageItems, safePage, totalPages, totalItems, startItem, endItem } = useMemo(
    () => paginateItems(filtered, currentPage),
    [filtered, currentPage]
  );

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  };

  useEffect(() => {
    if (!previewRecord) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (exportModalOpen || copyModalState) return;
      if (previewDialogRef.current && !isTopmostDialog(previewDialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        setPreviewRecord(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (filtered.length <= 1) return;
        const idx = filtered.findIndex(
          (q) => q.quoteNumber === previewRecord.quoteNumber
        );
        if (idx < 0) return;
        e.preventDefault();
        const nextIdx = moveListIndex(
          idx,
          e.key === 'ArrowRight' ? 1 : -1,
          filtered.length
        );
        if (nextIdx >= 0 && filtered[nextIdx]) {
          setPreviewRecord(filtered[nextIdx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [previewRecord, filtered, exportModalOpen, copyModalState]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };


  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden print:block print:space-y-0 print:overflow-visible">
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 print:hidden">
        <div>
          <h2 className="text-base sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            {t('ประวัติใบเสนอราคา', 'Quotation History')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] tabular-nums">
            {t(
              `ทั้งหมด ${filtered.length.toLocaleString('en-US')} ฉบับ`,
              `${filtered.length.toLocaleString('en-US')} quotations`
            )}
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="shrink-0 relative print:hidden">
        <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
        <input
          ref={searchInputRef}
          type="text"
          data-search-input="true"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCurrentPage(1);
          }}
          onKeyDown={(e) => {
            if (isImeComposingEvent(e)) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              if (searchQuery) {
                setSearchQuery('');
                setCurrentPage(1);
              } else {
                e.currentTarget.blur();
              }
            } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
              if (pageItems.length > 0) {
                e.preventDefault();
                focusRow(0);
              }
            }
          }}
          placeholder={t(
            'ค้นหาเลขที่ใบเสนอราคา, รหัสลูกค้า, ชื่อร้าน, สาขา หรือหมายเหตุภายใน...',
            'Search by quotation number, customer code, name, branch, or internal note...'
          )}
          className="w-full min-h-[40px] sm:min-h-[42px] macos-glass-btn rounded-full pl-10 pr-10 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF] transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCurrentPage(1);
              searchInputRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* History List */}
      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden print:hidden">
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2">
            <Clock className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
              {t('ไม่พบประวัติใบเสนอราคา', 'No quotation history found')}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div
              ref={desktopScrollRef}
              className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto scroll-touch"
            >
              <table className="w-full min-w-[980px] text-center border-collapse text-xs sm:text-sm">
                <thead className="macos-table-sticky-head">
                  <tr className="text-xs font-semibold text-center">
                    <th className="p-3.5 text-center whitespace-nowrap">{t('เลขที่ใบเสนอราคา', 'Quotation No.')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('วันที่', 'Date')}</th>
                    <th className="p-3.5 text-center min-w-[200px]">{t('ชื่อร้าน / ลูกค้า', 'Customer Name')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('ผู้ดูแล', 'Caretaker')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('ยอดสุทธิ (บาท)', 'Grand Total (THB)')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('ภาษี', 'VAT')}</th>
                    <th className="p-3.5 text-center min-w-[160px] max-w-[240px]">{t('หมายเหตุ', 'Note')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                  {pageItems.map((q, rowIdx) => {
                    const isRowSelected = previewRecord?.quoteNumber === q.quoteNumber;
                    return (
                    <tr
                      key={q.quoteNumber}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      tabIndex={0}
                      aria-selected={isRowSelected}
                      data-selected={isRowSelected ? 'true' : 'false'}
                      onKeyDown={(e) => {
                        if (isImeComposingEvent(e)) return;
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (rowIdx < pageItems.length - 1) focusRow(rowIdx + 1);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (rowIdx === 0) searchInputRef.current?.focus();
                          else focusRow(rowIdx - 1);
                        } else if (e.key === 'ArrowLeft') {
                          if (safePage > 1) {
                            e.preventDefault();
                            handlePageChange(safePage - 1);
                            requestAnimationFrame(() => focusRow(0));
                          }
                        } else if (e.key === 'ArrowRight') {
                          if (safePage < totalPages) {
                            e.preventDefault();
                            handlePageChange(safePage + 1);
                            requestAnimationFrame(() => focusRow(0));
                          }
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          setPreviewRecord(q);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          searchInputRef.current?.focus();
                        }
                      }}
                      onClick={() => setPreviewRecord(q)}
                      className={`cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:bg-[var(--macos-row-selected-bg)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--macos-accent)] ${
                        isRowSelected ? 'macos-row-selected' : ''
                      }`}
                    >
                      <td className="p-3.5 font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">
                        {q.quoteNumber}
                      </td>
                      <td className="p-3.5 text-[#6E6E73] dark:text-[#98989D] whitespace-nowrap tabular-nums">
                        {q.date}
                      </td>
                      <td className="p-3.5 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <div>{q.customerName}</div>
                        {q.customerBranch?.trim() && (
                          <div className="text-[11px] font-normal text-[#86868B] dark:text-[#98989D]">
                            {t('สาขา:', 'Branch:')} {q.customerBranch.trim()}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-[#6E6E73] dark:text-[#D1D1D6] whitespace-nowrap">
                        <div>{q.salesContact?.trim() || '-'}</div>
                        {q.salesPhone?.trim() && (
                          <div className="text-[11px] text-[#86868B] dark:text-[#98989D] tabular-nums">
                            {q.salesPhone.trim()}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums whitespace-nowrap">
                        {formatPrice(q.grandTotal)}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            q.includeVat
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#86868B] dark:text-[#98989D]'
                          }`}
                        >
                          {q.includeVat ? 'VAT 7%' : t('ไม่คิด VAT', 'No VAT')}
                        </span>
                      </td>
                      <td
                        className="p-3.5 max-w-[240px] text-left align-middle"
                        data-testid={`history-note-cell-${q.quoteNumber}`}
                      >
                        {q.internalNote?.trim() ? (
                          <div
                            title={q.internalNote.trim()}
                            className="inline-flex items-start gap-1.5 max-w-full rounded-md bg-[#FF9500]/12 dark:bg-[#FF9F0A]/18 border border-[#FF9500]/25 px-2 py-1 text-[11px] font-medium leading-snug text-[#9A4E00] dark:text-[#FFD60A]"
                          >
                            <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="break-words whitespace-pre-wrap line-clamp-2">
                              {q.internalNote.trim()}
                            </span>
                          </div>
                        ) : (
                          <div className="text-center text-xs text-[var(--macos-text-secondary)]">-</div>
                        )}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewRecord(q);
                            }}
                            aria-label={t(`ดูรายละเอียด ${q.quoteNumber}`, `View ${q.quoteNumber}`)}
                            className="p-2 rounded-full bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F]/85 dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditQuotation(q);
                            }}
                            aria-label={t(
                              `แก้ไขใบเสนอราคา ${q.quoteNumber}`,
                              `Edit quotation ${q.quoteNumber}`
                            )}
                            className="p-2 rounded-full bg-[#F2F2F7] dark:bg-[#323236] text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {onDuplicateQuotation && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCopyModalState({ mode: 'duplicate', record: q });
                              }}
                              title={t('คัดลอกใบเดิม (เลือกรายการได้)', 'Duplicate (pick items)')}
                              aria-label={t(
                                `คัดลอกใบเสนอราคา ${q.quoteNumber}`,
                                `Duplicate quotation ${q.quoteNumber}`
                              )}
                              className="p-2 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/18 text-[#007AFF] dark:text-[#409CFF] hover:bg-[#007AFF]/16 dark:hover:bg-[#0A84FF]/28 transition-colors"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                          )}
                          {canConvertToBackorder && onConvertToBackorder && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCopyModalState({ mode: 'backorder', record: q });
                              }}
                              title={t('แปลงเป็นรายการค้างส่ง (เลือกรายการได้)', 'Convert to backorder (pick items)')}
                              aria-label={t(
                                `แปลงใบเสนอราคา ${q.quoteNumber} เป็นรายการค้างส่ง`,
                                `Convert quotation ${q.quoteNumber} to backorder`
                              )}
                              className="p-2 rounded-full bg-amber-500/12 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 dark:hover:bg-amber-400/25 transition-colors"
                            >
                              <PackagePlus className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteQuotation(q);
                              }}
                              aria-label={t(
                                `ลบใบเสนอราคา ${q.quoteNumber}`,
                                `Delete quotation ${q.quoteNumber}`
                              )}
                              className="p-2 rounded-full bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.14] text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.16] dark:hover:bg-[#FF453A]/[0.24] transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (swipe-to-reveal actions only; tap card to open preview) */}
            <div
              ref={mobileScrollRef}
              className="md:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]"
            >
              {pageItems.map((q) => (
                <SwipeableRow
                  key={q.quoteNumber}
                  actions={[
                    {
                      label: t('ดู', 'View'),
                      icon: <Eye className="w-4 h-4" />,
                      tone: 'neutral',
                      onClick: () => setPreviewRecord(q),
                    },
                    {
                      label: t('แก้ไข', 'Edit'),
                      icon: <Pencil className="w-4 h-4" />,
                      tone: 'primary',
                      onClick: () => onEditQuotation(q),
                    },
                    ...(onDuplicateQuotation
                      ? [
                          {
                            label: t('คัดลอก', 'Copy'),
                            icon: <Copy className="w-4 h-4" />,
                            tone: 'neutral' as const,
                            onClick: () => setCopyModalState({ mode: 'duplicate', record: q }),
                          },
                        ]
                      : []),
                    ...(canConvertToBackorder && onConvertToBackorder
                      ? [
                          {
                            label: t('ค้างส่ง', 'Backorder'),
                            icon: <PackagePlus className="w-4 h-4" />,
                            tone: 'neutral' as const,
                            onClick: () => setCopyModalState({ mode: 'backorder', record: q }),
                          },
                        ]
                      : []),
                    ...(canDelete
                      ? [
                          {
                            label: t('ลบ', 'Delete'),
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger' as const,
                            onClick: () => onDeleteQuotation(q),
                          },
                        ]
                      : []),
                  ]}
                >
                  <div
                    onClick={() => setPreviewRecord(q)}
                    className="cursor-pointer p-3.5 space-y-1.5 bg-[var(--macos-surface)] hover:bg-[#F2F2F7]/75 dark:hover:bg-[#323236]/75 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-sm font-bold text-[#007AFF] dark:text-[#0A84FF]">
                        {q.quoteNumber}
                      </span>
                      <span className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums shrink-0">
                        {formatPrice(q.grandTotal)} ฿
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                      {q.customerName}
                    </div>
                    {q.customerBranch?.trim() && (
                      <div className="text-xs font-medium text-[#007AFF] dark:text-[#0A84FF] break-words">
                        {t('สาขา:', 'Branch:')} {q.customerBranch.trim()}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--macos-text-secondary)] tabular-nums">
                      <span>{q.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t(`${q.items.length} รายการ`, `${q.items.length} items`)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          q.includeVat
                            ? 'font-semibold text-[#248A3D] dark:text-[#30D158]'
                            : 'text-[var(--macos-text-secondary)]'
                        }
                      >
                        {q.includeVat ? 'VAT 7%' : t('ไม่คิด VAT', 'No VAT')}
                      </span>
                      {(q.salesContact?.trim() || q.salesPhone?.trim()) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#007AFF] dark:text-[#0A84FF] font-medium">
                            {t('ผู้ดูแล :', 'Caretaker :')} {q.salesContact?.trim() || '-'}
                            {q.salesPhone?.trim() ? ` (${q.salesPhone.trim()})` : ''}
                          </span>
                        </>
                      )}
                    </div>
                    {q.internalNote?.trim() && (
                      <div className="flex items-start gap-1.5 rounded-lg border border-[#FF9500]/25 bg-[#FF9500]/[0.09] dark:bg-[#FF9F0A]/[0.14] px-2.5 py-1.5 text-[11px] text-[#9A4E00] dark:text-[#FFD60A] break-words">
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          <strong>{t('หมายเหตุภายใน:', 'Internal Note:')}</strong>{' '}
                          {q.internalNote.trim()}
                        </span>
                      </div>
                    )}
                  </div>
                </SwipeableRow>
              ))}
            </div>
          </>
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

      {/* History Preview Modal */}
      {previewRecord && (
        <>
          {createPortal(
            <div
              ref={previewDialogRef}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/70 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
              role="dialog"
              aria-modal="true"
              aria-label={t(
                `รายละเอียดใบเสนอราคา ${previewRecord.quoteNumber}`,
                `Quotation ${previewRecord.quoteNumber} Preview`
              )}
              onClick={() => setPreviewRecord(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="macos-sheet w-full max-w-4xl max-h-full flex flex-col overflow-hidden animate-modal-enter"
              >
                <div className="shrink-0 px-4 py-3 macos-toolbar border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0 flex-1">
                    {t('ใบเสนอราคา', 'Quotation')} ({previewRecord.quoteNumber})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPreviewRecord(null)}
                    aria-label={t('ปิดรายละเอียดประวัติ', 'Close preview')}
                    className="macos-modal-close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch bg-[#E5E5EA]/75 dark:bg-[#161618]/80 p-2.5 sm:p-5 space-y-3">
                  {previewRecord.internalNote?.trim() && (
                    <div
                      data-testid="history-internal-note"
                      className="max-w-[794px] mx-auto rounded-xl border border-[#FF9500]/35 dark:border-[#FF9F0A]/40 bg-[#FF9500]/[0.12] dark:bg-[#FF9F0A]/[0.16] px-4 py-2.5 text-xs text-[#9A4E00] dark:text-[#FFD60A] flex items-start gap-2 print:hidden"
                    >
                      <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706] dark:text-[#FF9F0A]" />
                      <div className="min-w-0 break-words leading-relaxed">
                        <div className="font-bold">
                          {t('หมายเหตุภายใน (ไม่แสดงใน A4)', 'Internal Note (Not shown on A4)')}
                        </div>
                        <div className="mt-0.5 whitespace-pre-wrap">
                          {previewRecord.internalNote.trim()}
                        </div>
                      </div>
                    </div>
                  )}
                  <ResponsiveA4Preview>
                    <QuotationA4Sheet
                      quoteNumber={previewRecord.quoteNumber}
                      date={previewRecord.date}
                      customerId={previewRecord.customerId}
                      customerName={previewRecord.customerName}
                      customerBranch={previewRecord.customerBranch}
                      customerAddress={previewRecord.customerAddress}
                      customerTaxId={previewRecord.customerTaxId}
                      customerContact={previewRecord.customerContact}
                      customerShipping={previewRecord.customerShipping}
                      validDays={previewRecord.validDays}
                      paymentTerm={previewRecord.paymentTerm}
                      note={previewRecord.note}
                      salesContact={previewRecord.salesContact}
                      salesPhone={previewRecord.salesPhone}
                      includeVat={previewRecord.includeVat}
                      items={previewRecord.items}
                      lang={lang}
                    />
                  </ResponsiveA4Preview>
                </div>
                <div className="macos-modal-footer flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewRecord(null)}
                    className="macos-btn-secondary flex-1 sm:flex-none"
                  >
                    {t('ปิด', 'Close')}
                  </button>
                  <div className="flex flex-wrap items-center justify-end gap-2 flex-1">
                    {onDuplicateQuotation && (
                      <button
                        type="button"
                        onClick={() =>
                          setCopyModalState({ mode: 'duplicate', record: previewRecord })
                        }
                        className="macos-btn-secondary flex-1 sm:flex-none"
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('คัดลอกใบเดิม', 'Duplicate')}</span>
                      </button>
                    )}
                    {canConvertToBackorder && onConvertToBackorder && (
                      <button
                        type="button"
                        onClick={() =>
                          setCopyModalState({ mode: 'backorder', record: previewRecord })
                        }
                        className="macos-btn-secondary flex-1 sm:flex-none text-amber-700 dark:text-amber-300"
                      >
                        <PackagePlus className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('แปลงเป็นค้างส่ง', 'To Backorder')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExportModalOpen(true)}
                      className="macos-btn-secondary flex-1 sm:flex-none"
                    >
                      <FileImage className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('รูปภาพ', 'Image')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printWithQuotationTitle(previewRecord.quoteNumber, previewRecord.customerName)
                      }
                      className="macos-btn-secondary flex-1 sm:flex-none"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('พิมพ์/PDF', 'Print/PDF')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const rec = previewRecord;
                        setPreviewRecord(null);
                        onEditQuotation(rec);
                      }}
                      className="macos-btn-primary flex-1 sm:flex-none"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('แก้ไขใบนี้', 'Edit Quote')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )}

          <div className="hidden print:block">
            <QuotationA4Sheet
              id="a4-print-root"
              quoteNumber={previewRecord.quoteNumber}
              date={previewRecord.date}
              customerId={previewRecord.customerId}
              customerName={previewRecord.customerName}
              customerBranch={previewRecord.customerBranch}
              customerAddress={previewRecord.customerAddress}
              customerTaxId={previewRecord.customerTaxId}
              customerContact={previewRecord.customerContact}
              customerShipping={previewRecord.customerShipping}
              validDays={previewRecord.validDays}
              paymentTerm={previewRecord.paymentTerm}
              note={previewRecord.note}
              salesContact={previewRecord.salesContact}
              salesPhone={previewRecord.salesPhone}
              includeVat={previewRecord.includeVat}
              items={previewRecord.items}
              lang={lang}
            />
          </div>

          <div className="fixed -left-[9999px] top-0 pointer-events-none print:hidden">
            <div ref={exportRef}>
              <QuotationA4Sheet
                quoteNumber={previewRecord.quoteNumber}
                date={previewRecord.date}
                customerId={previewRecord.customerId}
                customerName={previewRecord.customerName}
                customerBranch={previewRecord.customerBranch}
                customerAddress={previewRecord.customerAddress}
                customerTaxId={previewRecord.customerTaxId}
                customerContact={previewRecord.customerContact}
                customerShipping={previewRecord.customerShipping}
                validDays={previewRecord.validDays}
                paymentTerm={previewRecord.paymentTerm}
                note={previewRecord.note}
                salesContact={previewRecord.salesContact}
                salesPhone={previewRecord.salesPhone}
                includeVat={previewRecord.includeVat}
                items={previewRecord.items}
                lang={lang}
              />
            </div>
          </div>

          <SaveImageModal
            open={exportModalOpen}
            defaultFilename={buildQuotationExportTitle(
              previewRecord.quoteNumber,
              previewRecord.customerName,
              'QT'
            )}
            exportElementRef={exportRef}
            onClose={() => setExportModalOpen(false)}
            onAlert={(title, message, variant) => onAlert?.(title, message, variant)}
          />
        </>
      )}

      <QuoteCopySelectModal
        open={Boolean(copyModalState)}
        mode={copyModalState?.mode || 'duplicate'}
        record={copyModalState?.record || null}
        onClose={() => setCopyModalState(null)}
        onConfirm={(rec, selectedItems, meta) => {
          const mode = copyModalState?.mode || 'duplicate';
          setCopyModalState(null);
          setPreviewRecord(null);
          if (mode === 'backorder') {
            onConvertToBackorder?.(rec, selectedItems, meta);
          } else {
            onDuplicateQuotation?.(rec, selectedItems);
          }
        }}
      />
    </div>
  );
};
