import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  MapPin,
  Plus,
  Search,
  Table2,
  Trash2,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import { PaginationBar } from './PaginationBar';
import { SwipeableRow } from './SwipeableRow';
import { BackorderImagesPanel } from './BackorderImagesPanel';
import {
  formatBackorderDateDisplay,
  getDayDifferenceFromToday,
  groupBackorderEntriesForDisplay,
  groupBackordersByCustomer,
  type GroupedBackorderEntry,
} from '../shared/backorderUtils';
import {
  getGoogleDriveViewUrl,
  isGoogleDriveImageUrl,
} from '../shared/imageUpload';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { paginateItems } from '../shared/pagination';
import { calculateQuotationLine, formatPrice } from '../shared/quotationMath';
import type { NotificationFocusTarget } from '../shared/notificationHelpers';
import type { BackorderRecord } from '../shared/types';

interface BackorderRecordsPageProps {
  backorders: BackorderRecord[];
  readOnly?: boolean;
  focusTarget?: NotificationFocusTarget | null;
  onOpenEntryPage: () => void;
  onEditBackorder: (record: BackorderRecord) => void;
  onDeleteBackorder: (record: BackorderRecord) => void;
  onUpdateBackorderImages?: (record: BackorderRecord, images: string[]) => Promise<void> | void;
  onAlert?: (
    title: string,
    message: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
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
  focusTarget = null,
  onOpenEntryPage,
  onEditBackorder,
  onDeleteBackorder,
  onUpdateBackorderImages,
  onAlert,
  onStartBackorderForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [detailAnchorRecordId, setDetailAnchorRecordId] = useState<string | null>(null);
  const [quickPreviewImage, setQuickPreviewImage] = useState<{
    images: string[];
    index: number;
    label: string;
  } | null>(null);

  const referenceDate = useMemo(() => new Date(), [backorders]);
  const deferredSearch = useDeferredValue(search);

  const allGroupedEntries = useMemo(
    () => groupBackorderEntriesForDisplay(backorders, referenceDate),
    [backorders, referenceDate]
  );

  const detailGroup = useMemo(() => {
    if (!detailAnchorRecordId) return null;
    return (
      allGroupedEntries.find((g) =>
        g.records.some((r) => r.id === detailAnchorRecordId)
      ) || null
    );
  }, [allGroupedEntries, detailAnchorRecordId]);

  const lastHandledFocusNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focusTarget || focusTarget.page !== 'backorder-records') return;
    if (lastHandledFocusNonceRef.current === focusTarget.nonce) return;
    lastHandledFocusNonceRef.current = focusTarget.nonce;
    setCurrentPage(1);
    const nextSearch = (focusTarget.searchQuery ?? '').trim();
    if (nextSearch) {
      setSearch(nextSearch);
    }
    if (focusTarget.openDetail !== false && focusTarget.targetId) {
      const targetIdLower = focusTarget.targetId.trim().toLowerCase();
      const matched = backorders.find(
        (b) =>
          b.id.trim().toLowerCase() === targetIdLower ||
          (b.poNumber || '').trim().toLowerCase() === targetIdLower
      );
      if (matched) {
        setDetailAnchorRecordId(matched.id);
      }
    }
  }, [focusTarget, backorders]);

  const openDetailModal = (group: GroupedBackorderEntry) => {
    setDetailAnchorRecordId(group.primaryRecord.id);
  };

  const closeDetailModal = () => {
    setDetailAnchorRecordId(null);
  };

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileTableScrollRef = useRef<HTMLDivElement | null>(null);
  const cardsScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const quickSwipeStartXRef = useRef<number | null>(null);

  useBackHandler(Boolean(quickPreviewImage), () => setQuickPreviewImage(null));
  useBackHandler(Boolean(detailGroup) && !quickPreviewImage, closeDetailModal);

  useEffect(() => {
    if (!quickPreviewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setQuickPreviewImage(null);
      } else if (e.key === 'ArrowLeft' && quickPreviewImage.images.length > 1) {
        e.preventDefault();
        setQuickPreviewImage((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : null
        );
      } else if (e.key === 'ArrowRight' && quickPreviewImage.images.length > 1) {
        e.preventDefault();
        setQuickPreviewImage((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [quickPreviewImage]);

  useEffect(() => {
    if (!detailGroup || quickPreviewImage) return;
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
  }, [detailGroup, quickPreviewImage]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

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

  const groupedEntries = useMemo(
    () => groupBackorderEntriesForDisplay(filteredRecords, referenceDate),
    [filteredRecords, referenceDate]
  );

  const totalLineItems = useMemo(
    () => groupedEntries.reduce((sum, g) => sum + g.totalItems, 0),
    [groupedEntries]
  );

  const storeGroups = useMemo(() => {
    const rawGroups = groupBackordersByCustomer(filteredRecords, referenceDate);
    return rawGroups.map((group) => ({
      ...group,
      entries: groupBackorderEntriesForDisplay(group.records, referenceDate),
    }));
  }, [filteredRecords, referenceDate]);

  const rowPagination = useMemo(
    () => paginateItems(groupedEntries, currentPage),
    [groupedEntries, currentPage]
  );

  const cardPagination = useMemo(
    () => paginateItems(storeGroups, currentPage),
    [storeGroups, currentPage]
  );

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
    if (mobileTableScrollRef.current) mobileTableScrollRef.current.scrollTop = 0;
    if (cardsScrollRef.current) cardsScrollRef.current.scrollTop = 0;
  };

  const handleUpdateGroupImages = async (
    group: GroupedBackorderEntry,
    nextImages: string[]
  ) => {
    if (!onUpdateBackorderImages) return;
    await onUpdateBackorderImages(group.primaryRecord, nextImages);
    // Keep consolidated images on primaryRecord so merged groups never duplicate or resurrect removed images
    for (const rec of group.records) {
      if (rec.id !== group.primaryRecord.id && (rec.images?.length || 0) > 0) {
        await onUpdateBackorderImages(rec, []);
      }
    }
  };

  const renderRelativeDayLabel = (dateStr: string) => {
    const diff = getDayDifferenceFromToday(dateStr, referenceDate);
    if (diff === null) return null;
    if (diff === 0) {
      return (
        <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#34C759]/12 dark:bg-[#30D158]/18 text-[#248A3D] dark:text-[#30D158] border border-[#34C759]/25 dark:border-[#30D158]/30">
          {t('วันนี้', 'Today')}
        </span>
      );
    }
    if (diff > 0) {
      return (
        <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/18 text-[#007AFF] dark:text-[#409CFF] border border-[#007AFF]/20 dark:border-[#0A84FF]/30">
          {t(`อีก ${diff} วัน`, `In ${diff}d`)}
        </span>
      );
    }
    return (
      <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.15] text-[#D70015] dark:text-[#FF6961] border border-[#FF3B30]/20 dark:border-[#FF453A]/30">
        {t(`เลยกำหนด ${Math.abs(diff)} วัน`, `${Math.abs(diff)}d overdue`)}
      </span>
    );
  };

  const renderMergedBadge = (group: GroupedBackorderEntry) => {
    if (!group.isCombined) return null;
    const reasonLabel =
      group.mergedReason === 'both'
        ? t('วัน/PO เดียวกัน', 'Same date/PO')
        : group.mergedReason === 'po'
          ? t('PO เดียวกัน', 'Same PO')
          : t('วันเดียวกัน', 'Same date');
    return (
      <span
        className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/18 text-[#007AFF] dark:text-[#409CFF] border border-[#007AFF]/20 dark:border-[#0A84FF]/30 whitespace-nowrap"
        title={reasonLabel}
      >
        <Layers className="w-3 h-3 shrink-0" />
        <span>{t(`รวม ${group.totalItems} รายการ · ${reasonLabel}`, `${group.totalItems} items · ${reasonLabel}`)}</span>
      </span>
    );
  };

  const renderSingleThumbnail = (
    group: GroupedBackorderEntry,
    sizeClass = 'w-12 h-12'
  ) => {
    if (!group.primaryImage) {
      return (
        <div
          className={`${sizeClass} rounded-xl border border-dashed border-[var(--macos-hairline)] bg-black/[0.02] dark:bg-white/[0.03] flex items-center justify-center text-[#AEAEB2] dark:text-[#636366] shrink-0`}
          aria-label={t('ไม่มีรูปภาพ', 'No image')}
        >
          <ImageIcon className="w-4 h-4 opacity-60" />
        </div>
      );
    }

    const previewLabel = [
      group.customerName,
      group.poNumbers.length > 0 ? `PO: ${group.poNumbers.join(', ')}` : '',
      group.closestDate ? formatBackorderDateDisplay(group.closestDate, lang) : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const extraCount = Math.max(0, group.allImages.length - 1);

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setQuickPreviewImage({
            images: group.allImages,
            index: 0,
            label: previewLabel,
          });
        }}
        aria-label={t(`ดูรูปภาพ ${group.customerName}`, `View image for ${group.customerName}`)}
        className={`group relative ${sizeClass} rounded-xl overflow-hidden border border-[var(--macos-hairline)] bg-black/[0.04] dark:bg-white/[0.05] shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]`}
      >
        <img
          src={group.primaryImage}
          alt={previewLabel || t('รูปภาพรายการค้างส่ง', 'Backorder image')}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
        />
        {extraCount > 0 && (
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold leading-none tabular-nums shadow-sm pointer-events-none">
            +{extraCount}
          </span>
        )}
        <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
          <ZoomIn className="w-4 h-4 text-white drop-shadow" />
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Header & Controls */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            {t('ข้อมูลค้างส่ง', 'Saved Backorders')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] tabular-nums">
            {groupedEntries.length.toLocaleString('en-US')}{' '}
            {t('รายการ', 'entries')}
            {totalLineItems !== groupedEntries.length && (
              <>
                {' · '}
                {totalLineItems.toLocaleString('en-US')} {t('สินค้า', 'items')}
              </>
            )}
            {readOnly && ` · ${t('ดูอย่างเดียว', 'View Only')}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {/* 2-Format View Switcher: Table vs Store Cards */}
          <div
            className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex rounded-full border border-[var(--macos-hairline-subtle)] bg-black/[0.055] dark:bg-white/[0.08] backdrop-blur-xl p-[3px]"
            role="group"
            aria-label={t('เลือกรูปแบบการแสดงผล', 'Select display mode')}
          >
            <button
              type="button"
              onClick={() => {
                setViewMode('table');
                setCurrentPage(1);
              }}
              aria-pressed={viewMode === 'table'}
              className={`min-h-[34px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'table'
                  ? 'macos-nav-active'
                  : 'text-[#48484A] dark:text-[#D1D1D6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('รูปแบบตาราง', 'Table View')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('cards');
                setCurrentPage(1);
              }}
              aria-pressed={viewMode === 'cards'}
              className={`min-h-[34px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'macos-nav-active'
                  : 'text-[#48484A] dark:text-[#D1D1D6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>{t('จัดกลุ่มตามร้านค้า', 'Store Cards')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="shrink-0 relative">
        <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          data-search-input="true"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCurrentPage(1);
          }}
          onKeyDown={(e) => {
            if (isImeComposingEvent(e)) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              if (search) {
                setSearch('');
                setCurrentPage(1);
              } else {
                e.currentTarget.blur();
              }
            } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
              if (viewMode === 'table' && rowPagination.pageItems.length > 0) {
                e.preventDefault();
                focusRow(0);
              }
            }
          }}
          placeholder={t(
            'ค้นหา รหัสลูกค้า, ชื่อร้าน, สาขา, เลขที่ PO, การขนส่ง, รหัส/ชื่อสินค้า หรือวันที่...',
            'Search by Customer ID, Store Name, Branch, PO No., Shipping, Product, or Date...'
          )}
          className="w-full min-h-[42px] sm:min-h-[40px] bg-[var(--macos-surface)] border border-[var(--macos-hairline)] rounded-full pl-10 pr-10 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
        />
        {search && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCurrentPage(1);
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Content Area */}
      <div
        className={
          groupedEntries.length > 0
            ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
            : 'flex-1 min-h-0 overflow-y-auto scroll-touch pr-0.5 sm:pr-1 pb-4'
        }
      >
        {groupedEntries.length === 0 ? (
          <div className="macos-panel py-16 text-center px-6 space-y-3">
            <Calendar className="w-10 h-10 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
              {backorders.length === 0
                ? t('ยังไม่มีข้อมูลรายการค้างส่งในระบบ', 'No saved backorders yet')
                : t('ไม่พบรายการค้างส่งที่ตรงกับคำค้นหา', 'No backorders match your search')}
            </p>
            {backorders.length === 0 && !readOnly && (
              <button
                type="button"
                onClick={onOpenEntryPage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t('บันทึกรายการค้างส่งแรก', 'Create First Backorder')}</span>
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* FORMAT 1: Table View (1 entry/combined same-date or same-PO group -> 1 single image) */
          <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
            {/* Desktop Table */}
            <div
              ref={tableScrollRef}
              className="hidden lg:block flex-1 min-h-0 overflow-x-auto overflow-y-auto scroll-touch"
            >
              <table className="w-full min-w-[880px] text-left border-collapse text-xs">
                <thead className="macos-table-sticky-head">
                  <tr className="font-semibold text-center">
                    <th className="p-3 text-center whitespace-nowrap w-[72px]">{t('รูปภาพ', 'Image')}</th>
                    <th className="p-3 text-center whitespace-nowrap">{t('วันที่', 'Date')}</th>
                    <th className="p-3 text-center whitespace-nowrap">{t('เลขที่ PO', 'PO No.')}</th>
                    <th className="p-3 text-center min-w-[160px]">{t('ชื่อลูกค้า', 'Customer')}</th>
                    <th className="p-3 text-center min-w-[120px]">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="p-3 text-center min-w-[260px]">{t('รายการสินค้า', 'Products')}</th>
                    <th className="p-3 text-center whitespace-nowrap">{t('ยอดสุทธิ', 'Amount')}</th>
                    <th className="p-3 text-center min-w-[110px]">{t('หมายเหตุ', 'Note')}</th>
                    {!readOnly && (
                      <th className="p-3 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                  {rowPagination.pageItems.map((group: GroupedBackorderEntry, rowIdx) => {
                    const isRowSelected = detailGroup?.groupKey === group.groupKey;
                    const singleRecord = group.records.length === 1 ? group.records[0] : null;
                    return (
                      <tr
                        key={group.groupKey}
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
                            if (rowIdx < rowPagination.pageItems.length - 1) focusRow(rowIdx + 1);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (rowIdx === 0) searchInputRef.current?.focus();
                            else focusRow(rowIdx - 1);
                          } else if (e.key === 'ArrowLeft') {
                            if (rowPagination.safePage > 1) {
                              e.preventDefault();
                              handlePageChange(rowPagination.safePage - 1);
                              requestAnimationFrame(() => focusRow(0));
                            }
                          } else if (e.key === 'ArrowRight') {
                            if (rowPagination.safePage < rowPagination.totalPages) {
                              e.preventDefault();
                              handlePageChange(rowPagination.safePage + 1);
                              requestAnimationFrame(() => focusRow(0));
                            }
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            openDetailModal(group);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            searchInputRef.current?.focus();
                          }
                        }}
                        onClick={() => openDetailModal(group)}
                        className={`hover:bg-black/[0.025] dark:hover:bg-white/[0.06] align-top cursor-pointer transition-colors focus:outline-none focus-visible:bg-[var(--macos-row-selected-bg)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--macos-accent)] ${
                          isRowSelected ? 'macos-row-selected' : ''
                        }`}
                      >
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center">
                            {renderSingleThumbnail(group, 'w-12 h-12')}
                          </div>
                        </td>
                        <td className="p-3 whitespace-nowrap space-y-1">
                          {group.dates.length <= 1 ? (
                            <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                              {formatBackorderDateDisplay(group.closestDate, lang)}
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              {group.dates.map((d) => (
                                <div
                                  key={d}
                                  className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums"
                                >
                                  {formatBackorderDateDisplay(d, lang)}
                                </div>
                              ))}
                            </div>
                          )}
                          <div>{renderRelativeDayLabel(group.closestDate)}</div>
                        </td>
                        <td className="p-3 font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF] whitespace-nowrap">
                          {group.poNumbers.length === 0 ? (
                            '-'
                          ) : (
                            <div className="space-y-0.5">
                              {group.poNumbers.map((po) => (
                                <div key={po}>{po}</div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {group.customerId && (
                              <span className="font-mono-nums text-[11px] font-bold text-[#007AFF] dark:text-[#0A84FF] mr-1.5">
                                [{group.customerId}]
                              </span>
                            )}
                            {group.customerName}
                          </div>
                          {group.customerBranch && (
                            <div className="text-[11px] font-medium text-[#007AFF] dark:text-[#0A84FF] mt-0.5">
                              {t('สาขา:', 'Branch:')} {group.customerBranch}
                            </div>
                          )}
                          {group.customerAddress && (
                            <div className="text-[11px] text-[var(--macos-text-secondary)] line-clamp-2 mt-0.5">
                              {group.customerAddress}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                          {group.customerShipping || '-'}
                        </td>
                        <td className="p-3 space-y-1.5">
                          {renderMergedBadge(group)}
                          <div className="divide-y divide-[var(--macos-hairline-subtle)]">
                            {group.rows.map((r, i) => (
                              <div
                                key={r.rowKey}
                                className={`flex items-baseline justify-between gap-2 ${
                                  i > 0 ? 'pt-1 mt-1' : ''
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-bold tabular-nums text-[var(--macos-text-secondary)] mr-1.5">
                                    {i + 1}.
                                  </span>
                                  <span className="font-mono-nums text-[11px] font-bold text-[#007AFF] dark:text-[#0A84FF] mr-1.5">
                                    {r.item.code}
                                  </span>
                                  <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    {r.item.name}
                                  </span>
                                </div>
                                <span className="shrink-0 tabular-nums font-semibold text-[#1D1D1F]/85 dark:text-[#D1D1D6] whitespace-nowrap">
                                  {r.item.qty} {r.item.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap tabular-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {formatPrice(group.totalAmount)} ฿
                        </td>
                        <td className="p-3 text-[var(--macos-text-secondary)] break-words">
                          {group.notes.length > 0 ? group.notes.join(' · ') : '-'}
                        </td>
                        {!readOnly && (
                          <td className="p-3 whitespace-nowrap text-center">
                            {singleRecord ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditBackorder(singleRecord);
                                  }}
                                  aria-label={t(`แก้ไข ${group.customerName}`, `Edit ${group.customerName}`)}
                                  title={t('แก้ไขรายการ', 'Edit')}
                                  className="p-1.5 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteBackorder(singleRecord);
                                  }}
                                  aria-label={t(`ลบ ${group.customerName}`, `Delete ${group.customerName}`)}
                                  title={t('ลบรายการ', 'Delete')}
                                  className="p-1.5 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.10] dark:hover:bg-[#FF453A]/20 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDetailModal(group);
                                }}
                                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F2F2F7] dark:bg-[#323236] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#007AFF] dark:text-[#409CFF] border border-[var(--macos-hairline)] transition-colors cursor-pointer"
                              >
                                {t(`ดู ${group.records.length} บิล`, `${group.records.length} bills`)}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet List inside Table View */}
            <div
              ref={mobileTableScrollRef}
              className="lg:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]"
            >
              {rowPagination.pageItems.map((group) => {
                const singleRecord = group.records.length === 1 ? group.records[0] : null;
                return (
                  <SwipeableRow
                    key={group.groupKey}
                    actions={
                      readOnly || !singleRecord
                        ? []
                        : [
                            {
                              label: t('แก้ไข', 'Edit'),
                              icon: <Edit3 className="w-4 h-4" />,
                              tone: 'primary',
                              onClick: () => onEditBackorder(singleRecord),
                            },
                            {
                              label: t('ลบ', 'Delete'),
                              icon: <Trash2 className="w-4 h-4" />,
                              tone: 'danger',
                              onClick: () => onDeleteBackorder(singleRecord),
                            },
                          ]
                    }
                  >
                    <div
                      onClick={() => openDetailModal(group)}
                      className="p-3.5 flex items-start gap-3 bg-[var(--macos-surface)] cursor-pointer hover:bg-[#F2F2F7]/75 dark:hover:bg-[#323236]/75 transition-colors"
                    >
                      {group.primaryImage && renderSingleThumbnail(group, 'w-14 h-14 sm:w-16 sm:h-16')}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                                {group.dates.length <= 1
                                  ? formatBackorderDateDisplay(group.closestDate, lang)
                                  : group.dates.map((d) => formatBackorderDateDisplay(d, lang)).join(', ')}
                              </span>
                              {renderRelativeDayLabel(group.closestDate)}
                            </div>
                            <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-snug break-words">
                              {group.customerId ? `[${group.customerId}] ` : ''}
                              {group.customerName}
                            </div>
                          </div>
                          <div className="text-right shrink-0 flex flex-col items-end gap-1">
                            <div className="text-sm font-bold tabular-nums text-[#007AFF] dark:text-[#0A84FF]">
                              {formatPrice(group.totalAmount)} ฿
                            </div>
                            {group.poNumbers.length > 0 && (
                              <div className="text-[11px] font-mono-nums text-[var(--macos-text-secondary)] max-w-[125px] sm:max-w-[200px] truncate">
                                PO: {group.poNumbers.join(', ')}
                              </div>
                            )}
                            {!readOnly && singleRecord && (
                              <div className="hidden sm:flex items-center gap-1 pt-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditBackorder(singleRecord);
                                  }}
                                  aria-label={t('แก้ไขรายการ', 'Edit backorder')}
                                  className="p-1.5 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteBackorder(singleRecord);
                                  }}
                                  aria-label={t('ลบรายการ', 'Delete backorder')}
                                  className="p-1.5 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/10 dark:hover:bg-[#FF453A]/18 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {renderMergedBadge(group)}

                        <div className="space-y-1 text-xs text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                          {group.rows.map((r, i) => (
                            <div key={r.rowKey} className="flex items-start justify-between gap-2">
                              <div className="min-w-0 break-words leading-snug">
                                <span className="font-bold tabular-nums text-[var(--macos-text-secondary)] mr-1">
                                  {i + 1}.
                                </span>
                                <span className="font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF] mr-1">
                                  {r.item.code}
                                </span>
                                <span className="font-medium">{r.item.name}</span>
                              </div>
                              <span className="shrink-0 font-bold tabular-nums whitespace-nowrap">
                                {r.item.qty} {r.item.unit}
                              </span>
                            </div>
                          ))}
                        </div>

                        {(group.customerShipping || group.notes.length > 0) && (
                          <div className="pt-0.5 text-[11px] text-[var(--macos-text-secondary)] truncate">
                            {group.customerShipping ? `${t('ขนส่ง:', 'Ship:')} ${group.customerShipping}` : ''}
                            {group.customerShipping && group.notes.length > 0 ? ' · ' : ''}
                            {group.notes.length > 0 ? `${t('หมายเหตุ:', 'Note:')} ${group.notes.join(' · ')}` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </SwipeableRow>
                );
              })}
            </div>

            <PaginationBar
              safePage={rowPagination.safePage}
              totalPages={rowPagination.totalPages}
              totalItems={rowPagination.totalItems}
              startItem={rowPagination.startItem}
              endItem={rowPagination.endItem}
              onPageChange={handlePageChange}
            />
          </div>
        ) : (
          /* FORMAT 2: Store Cards View (grouped by store, each date/PO group shows 1 image) */
          <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
            <div
              ref={cardsScrollRef}
              className="flex-1 min-h-0 overflow-y-auto scroll-touch p-3 sm:p-4 bg-[#F5F5F7]/45 dark:bg-[#161618]/35"
            >
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {cardPagination.pageItems.map((store) => (
                  <div
                    key={store.storeKey}
                    className="macos-panel overflow-hidden flex flex-col"
                  >
                    {/* Store Card Header */}
                    <div className="p-4 border-b border-[var(--macos-hairline)] bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {store.customerId && (
                              <span className="text-xs font-mono-nums font-bold px-2.5 py-0.5 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] text-white">
                                {store.customerId}
                              </span>
                            )}
                            <h3 className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                              {store.customerName}
                            </h3>
                          </div>
                          {store.customerBranch && (
                            <div className="mt-1 text-xs font-medium text-[#007AFF] dark:text-[#0A84FF]">
                              {t('สาขา:', 'Branch:')} {store.customerBranch}
                            </div>
                          )}
                          {store.customerAddress && (
                            <div className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--macos-text-secondary)]">
                              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--macos-text-secondary)]" />
                              <span>{store.customerAddress}</span>
                            </div>
                          )}
                          {store.customerShipping && (
                            <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--macos-text-secondary)]">
                              <Truck className="w-3.5 h-3.5 shrink-0 text-[var(--macos-text-secondary)]" />
                              <span>
                                {t('การขนส่ง:', 'Shipping:')}{' '}
                                <strong className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {store.customerShipping}
                                </strong>
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <div>{renderRelativeDayLabel(store.closestDate)}</div>
                          <div className="text-sm font-bold tabular-nums text-[#007AFF] dark:text-[#0A84FF]">
                            {formatPrice(store.totalAmount)} ฿
                          </div>
                          <div className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums">
                            {store.entries.length} {t('กลุ่ม', 'groups')} · {store.totalItems} {t('สินค้า', 'items')}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[var(--macos-text-secondary)]">
                          {t('ใกล้วันจริงที่สุด:', 'Closest date:')}{' '}
                          <strong className="text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                            {formatBackorderDateDisplay(store.closestDate, lang)}
                          </strong>
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartBackorderForCustomer({
                                customerId: store.customerId,
                                customerName: store.customerName,
                                customerBranch: store.customerBranch,
                                customerAddress: store.customerAddress,
                                customerShipping: store.customerShipping,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t('เพิ่มรายการร้านนี้', 'Add Item for Store')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Store Grouped Entries (same date or same PO merged with 1 single image) */}
                    <div className="divide-y divide-[var(--macos-hairline-subtle)] flex-1">
                      {store.entries.map((group) => {
                        const singleRecord = group.records.length === 1 ? group.records[0] : null;
                        return (
                          <SwipeableRow
                            key={group.groupKey}
                            actions={
                              readOnly || !singleRecord
                                ? []
                                : [
                                    {
                                      label: t('แก้ไข', 'Edit'),
                                      icon: <Edit3 className="w-4 h-4" />,
                                      tone: 'primary',
                                      onClick: () => onEditBackorder(singleRecord),
                                    },
                                    {
                                      label: t('ลบ', 'Delete'),
                                      icon: <Trash2 className="w-4 h-4" />,
                                      tone: 'danger',
                                      onClick: () => onDeleteBackorder(singleRecord),
                                    },
                                  ]
                            }
                          >
                            <div
                              onClick={() => openDetailModal(group)}
                              className="p-3.5 flex items-start gap-3 hover:bg-[#F2F2F7]/70 dark:hover:bg-white/[0.05] bg-[var(--macos-surface)] cursor-pointer transition-colors"
                            >
                              {group.primaryImage && renderSingleThumbnail(group, 'w-14 h-14 sm:w-16 sm:h-16')}
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                                    {group.dates.length <= 1
                                      ? formatBackorderDateDisplay(group.closestDate, lang)
                                      : group.dates.map((d) => formatBackorderDateDisplay(d, lang)).join(', ')}
                                  </span>
                                  {renderRelativeDayLabel(group.closestDate)}
                                  {group.poNumbers.length > 0 && (
                                    <span className="text-[11px] font-mono-nums font-semibold px-2 py-0.5 rounded-full bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F]/85 dark:text-[#D1D1D6] border border-[var(--macos-hairline)]">
                                      PO: {group.poNumbers.join(', ')}
                                    </span>
                                  )}
                                  {renderMergedBadge(group)}
                                </div>

                                <div className="space-y-1">
                                  {group.rows.map((r, i) => (
                                    <div key={r.rowKey} className="text-xs text-[#1D1D1F] dark:text-[#F5F5F7] flex items-start justify-between gap-2">
                                      <div className="min-w-0 break-words leading-snug">
                                        <span className="font-bold tabular-nums text-[var(--macos-text-secondary)] mr-1.5">
                                          {i + 1}.
                                        </span>
                                        <span className="font-mono-nums font-bold text-[#007AFF] dark:text-[#0A84FF] mr-1.5">
                                          {r.item.code}
                                        </span>
                                        <span className="font-medium">{r.item.name}</span>
                                      </div>
                                      <span className="shrink-0 tabular-nums font-semibold text-[#1D1D1F]/85 dark:text-[#D1D1D6] whitespace-nowrap">
                                        {r.item.qty} {r.item.unit}
                                      </span>
                                    </div>
                                  ))}
                                </div>

                                {(group.customerShipping || group.notes.length > 0) && (
                                  <div className="text-[11px] text-[var(--macos-text-secondary)] flex flex-wrap gap-x-3 gap-y-0.5">
                                    {group.customerShipping && (
                                      <span>
                                        {t('ขนส่ง:', 'Ship:')} {group.customerShipping}
                                      </span>
                                    )}
                                    {group.notes.length > 0 && (
                                      <span>
                                        {t('หมายเหตุ:', 'Note:')} {group.notes.join(' · ')}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="shrink-0 flex flex-col items-end gap-1.5">
                                <div className="text-xs font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {formatPrice(group.totalAmount)} ฿
                                </div>
                                {!readOnly && singleRecord && (
                                  <div className="hidden sm:flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onEditBackorder(singleRecord);
                                      }}
                                      aria-label={t('แก้ไขรายการ', 'Edit backorder')}
                                      title={t('แก้ไขรายการ', 'Edit')}
                                      className="p-1.5 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18 transition-colors cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onDeleteBackorder(singleRecord);
                                      }}
                                      aria-label={t('ลบรายการ', 'Delete backorder')}
                                      title={t('ลบรายการ', 'Delete')}
                                      className="p-1.5 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/10 dark:hover:bg-[#FF453A]/18 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </SwipeableRow>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <PaginationBar
              safePage={cardPagination.safePage}
              totalPages={cardPagination.totalPages}
              totalItems={cardPagination.totalItems}
              startItem={cardPagination.startItem}
              endItem={cardPagination.endItem}
              onPageChange={handlePageChange}
              itemLabel={t('ร้านค้า', 'stores')}
            />
          </div>
        )}
      </div>

      {/* Quick Lightbox Preview (from table/card thumbnail click) */}
      {quickPreviewImage &&
        quickPreviewImage.images[quickPreviewImage.index] &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('ดูรูปภาพขนาดใหญ่', 'Image Preview')}
            onClick={() => setQuickPreviewImage(null)}
            className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl flex items-center justify-between gap-2 pb-3 text-white"
            >
              <div className="flex items-center gap-2 min-w-0">
                {quickPreviewImage.images.length > 1 && (
                  <span className="text-sm font-semibold tabular-nums shrink-0">
                    {quickPreviewImage.index + 1} / {quickPreviewImage.images.length}
                  </span>
                )}
                <span className="text-sm font-semibold truncate">{quickPreviewImage.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isGoogleDriveImageUrl(quickPreviewImage.images[quickPreviewImage.index]) && (
                  <a
                    href={getGoogleDriveViewUrl(quickPreviewImage.images[quickPreviewImage.index])}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t('เปิดรูปต้นฉบับ', 'Open original')}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setQuickPreviewImage(null)}
                  aria-label={t('ปิด', 'Close')}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => {
                quickSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (quickSwipeStartXRef.current === null || quickPreviewImage.images.length <= 1) {
                  return;
                }
                const endX = e.changedTouches[0]?.clientX;
                if (typeof endX !== 'number') return;
                const delta = endX - quickSwipeStartXRef.current;
                quickSwipeStartXRef.current = null;
                if (Math.abs(delta) < 40) return;
                if (delta > 0) {
                  setQuickPreviewImage((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.images.length) % prev.images.length,
                        }
                      : null
                  );
                } else {
                  setQuickPreviewImage((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                  );
                }
              }}
              className="relative flex items-center justify-center max-w-4xl max-h-[75dvh] sm:max-h-[80vh] w-full select-none"
            >
              {quickPreviewImage.images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setQuickPreviewImage((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.images.length) % prev.images.length,
                          }
                        : null
                    )
                  }
                  aria-label={t('รูปก่อนหน้า', 'Previous image')}
                  className="absolute left-2 z-10 w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <img
                src={quickPreviewImage.images[quickPreviewImage.index]}
                alt={quickPreviewImage.label || t('รูปภาพรายการค้างส่ง', 'Backorder image')}
                className="max-w-full max-h-[75dvh] sm:max-h-[80vh] rounded-xl object-contain shadow-2xl bg-black/40"
              />
              {quickPreviewImage.images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setQuickPreviewImage((prev) =>
                      prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                    )
                  }
                  aria-label={t('รูปถัดไป', 'Next image')}
                  className="absolute right-2 z-10 w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Backorder Detail & Single Image Viewer Modal */}
      {detailGroup &&
        createPortal(
          <div
            ref={detailDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดค้างส่งและรูปภาพ', 'Backorder Details & Images')}
            onClick={closeDetailModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet rounded-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              {/* Modal Header */}
              <div className="macos-toolbar shrink-0 px-4 sm:px-5 py-3 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {detailGroup.customerId ? `[${detailGroup.customerId}] ` : ''}
                    {detailGroup.customerName}
                  </h3>
                  <div className="text-[11px] text-[var(--macos-text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span className="font-mono-nums">
                      {detailGroup.records.length === 1
                        ? detailGroup.primaryRecord.id
                        : t(`รวม ${detailGroup.records.length} บิล`, `${detailGroup.records.length} bills merged`)}
                    </span>
                    {detailGroup.poNumbers.length > 0 && (
                      <span className="font-mono-nums">· PO: {detailGroup.poNumbers.join(', ')}</span>
                    )}
                    <span className="tabular-nums">
                      ·{' '}
                      {detailGroup.dates
                        .map((d) => formatBackorderDateDisplay(d, lang))
                        .join(', ')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  aria-label={t('ปิด', 'Close')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-0 overflow-y-auto scroll-touch p-4 sm:p-5 space-y-4 bg-[#F5F5F7]/55 dark:bg-[#161618]/45">
                {/* Record Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="macos-inset-group p-3.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)]">
                      {t('ข้อมูลลูกค้า', 'Customer Information')}
                    </div>
                    <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {detailGroup.customerName}
                    </div>
                    {detailGroup.customerBranch && (
                      <div className="text-[#007AFF] dark:text-[#0A84FF] font-medium">
                        {t('สาขา:', 'Branch:')} {detailGroup.customerBranch}
                      </div>
                    )}
                    {detailGroup.customerAddress && (
                      <div className="text-[var(--macos-text-secondary)] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--macos-text-secondary)]" />
                        <span>{detailGroup.customerAddress}</span>
                      </div>
                    )}
                    {detailGroup.customerShipping && (
                      <div className="text-[var(--macos-text-secondary)] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 shrink-0 text-[var(--macos-text-secondary)]" />
                        <span>{detailGroup.customerShipping}</span>
                      </div>
                    )}
                  </div>
                  <div className="macos-inset-group p-3.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)]">
                      {t('รายละเอียดค้างส่ง', 'Backorder Details')}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--macos-text-secondary)]">{t('วันที่:', 'Date:')}</span>
                      <span className="font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] text-right">
                        {detailGroup.dates
                          .map((d) => formatBackorderDateDisplay(d, lang))
                          .join(', ')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--macos-text-secondary)]">{t('เลขที่ PO:', 'PO No.:')}</span>
                      <span className="font-mono-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-right">
                        {detailGroup.poNumbers.length > 0 ? detailGroup.poNumbers.join(', ') : '-'}
                      </span>
                    </div>
                    {detailGroup.isCombined && (
                      <div className="pt-1 flex justify-end">{renderMergedBadge(detailGroup)}</div>
                    )}
                    {detailGroup.notes.length > 0 && (
                      <div className="pt-1.5 border-t border-[var(--macos-hairline-subtle)] text-[var(--macos-text-secondary)]">
                        <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {t('หมายเหตุ:', 'Note:')}
                        </span>{' '}
                        {detailGroup.notes.join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Combined Items List */}
                <div className="macos-inset-group overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 border-b border-[var(--macos-hairline)] text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {t('รายการสินค้าค้างส่ง', 'Backorder Items')} ({detailGroup.totalItems})
                  </div>
                  <div className="divide-y divide-[var(--macos-hairline-subtle)]">
                    {detailGroup.rows.map((r, idx) => {
                      const calc = calculateQuotationLine(r.item);
                      return (
                        <div
                          key={r.rowKey || `${idx}-${r.item.code}`}
                          className="p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              <span className="font-bold tabular-nums text-[var(--macos-text-secondary)] mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-mono-nums font-bold text-[#007AFF] dark:text-[#0A84FF] mr-1.5">
                                {r.item.code || '-'}
                              </span>
                              {r.item.name}
                            </div>
                            <div className="text-[11px] text-[var(--macos-text-secondary)] flex flex-wrap gap-x-2.5 gap-y-0.5">
                              <span className="tabular-nums font-semibold">
                                {r.item.qty} {r.item.unit}
                              </span>
                              <span className="tabular-nums">
                                {t('ส่ง:', 'Due:')} {formatBackorderDateDisplay(r.date, lang)}
                              </span>
                              {r.poNumber && detailGroup.poNumbers.length > 1 && (
                                <span className="font-mono-nums">PO: {r.poNumber}</span>
                              )}
                              {r.item.note && r.item.note !== '-' && <span>{r.item.note}</span>}
                            </div>
                          </div>
                          <div className="shrink-0 font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {formatPrice(calc.lineTotal)} ฿
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="px-3.5 py-2.5 bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 border-t border-[var(--macos-hairline)] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {t('ยอดรวมสุทธิ', 'Grand Total')}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-[#007AFF] dark:text-[#0A84FF]">
                      {formatPrice(detailGroup.totalAmount)} ฿
                    </span>
                  </div>
                </div>

                {/* Attached Images (Unlimited multi-image upload for the entry / merged group) */}
                <BackorderImagesPanel
                  images={detailGroup.allImages}
                  readOnly={readOnly}
                  titleTh=""
                  titleEn=""
                  hintTh=""
                  hintEn=""
                  onChange={(nextImages) =>
                    handleUpdateGroupImages(detailGroup, nextImages)
                  }
                  onAlert={onAlert}
                />

                {/* Underlying Bills List (only when multiple saved records are merged together) */}
                {detailGroup.records.length > 1 && !readOnly && (
                  <div className="macos-inset-group overflow-hidden">
                    <div className="px-3.5 py-2 bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 border-b border-[var(--macos-hairline)] text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {t('จัดการแยกตามบิลที่รวมอยู่', 'Manage Individual Merged Records')} ({detailGroup.records.length})
                    </div>
                    <div className="divide-y divide-[var(--macos-hairline-subtle)]">
                      {detailGroup.records.map((rec) => (
                        <div
                          key={rec.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-mono-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                              {rec.id}
                              {rec.poNumber ? ` · PO: ${rec.poNumber}` : ''}
                            </div>
                            <div className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums">
                              {formatBackorderDateDisplay(rec.date, lang)} · {rec.items?.length || 0}{' '}
                              {t('สินค้า', 'items')} · {formatPrice(rec.grandTotal)} ฿
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                closeDetailModal();
                                onEditBackorder(rec);
                              }}
                              className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18 transition-colors cursor-pointer"
                              aria-label={t(`แก้ไข ${rec.id}`, `Edit ${rec.id}`)}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                closeDetailModal();
                                onDeleteBackorder(rec);
                              }}
                              className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/10 dark:hover:bg-[#FF453A]/18 transition-colors cursor-pointer"
                              aria-label={t(`ลบ ${rec.id}`, `Delete ${rec.id}`)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="macos-modal-footer flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeDetailModal}
                    className="macos-btn-secondary"
                  >
                    {t('ปิด', 'Close')}
                  </button>
                  {detailGroup.records.length === 1 && !readOnly ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailGroup.records[0];
                        closeDetailModal();
                        onDeleteBackorder(target);
                      }}
                      className="macos-btn-danger-soft"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('ลบ', 'Delete')}</span>
                    </button>
                  ) : readOnly ? (
                    <span className="text-[11px] text-[var(--macos-text-secondary)] px-1">
                      {t('ดูอย่างเดียว', 'View Only')}
                    </span>
                  ) : null}
                </div>
                {detailGroup.records.length === 1 && !readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailGroup.records[0];
                      closeDetailModal();
                      onEditBackorder(target);
                    }}
                    className="macos-btn-primary"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{t('แก้ไขรายการ', 'Edit Backorder')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
