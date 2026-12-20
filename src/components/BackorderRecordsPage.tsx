import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Edit3,
  Image as ImageIcon,
  ImagePlus,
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
import { SwipeableRow } from './SwipeableRow';
import {
  flattenAndSortBackorderRows,
  formatBackorderDateDisplay,
  getDayDifferenceFromToday,
  groupBackordersByCustomer,
  type FlattenedBackorderRow,
} from '../shared/backorderUtils';
import {
  compressImageFileToDataUrl,
  MAX_BACKORDER_IMAGES,
  MAX_IMAGE_DATA_URL_LENGTH,
} from '../shared/imageUpload';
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
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const modalImageInputRef = useRef<HTMLInputElement | null>(null);

  const detailRecord = useMemo(
    () => (detailRecordId ? backorders.find((b) => b.id === detailRecordId) || null : null),
    [backorders, detailRecordId]
  );

  const detailImages = detailRecord?.images || [];
  const safeSelectedIdx =
    detailImages.length > 0 ? Math.min(selectedImageIdx, detailImages.length - 1) : 0;

  const openDetailModal = (record: BackorderRecord) => {
    setDetailRecordId(record.id);
    setSelectedImageIdx(0);
    setUploadError(null);
  };

  const closeDetailModal = () => {
    setLightboxImage(null);
    setDetailRecordId(null);
    setUploadError(null);
  };

  useBackHandler(Boolean(detailRecord), closeDetailModal);
  useBackHandler(Boolean(lightboxImage), () => setLightboxImage(null));

  const handleUploadRecordImages = async (fileList: FileList | null) => {
    if (!detailRecord || !onUpdateBackorderImages || !fileList || fileList.length === 0) return;
    const currentImages = detailRecord.images || [];
    const remaining = MAX_BACKORDER_IMAGES - currentImages.length;
    if (remaining <= 0) {
      setUploadError(
        t(
          `แนบรูปภาพได้สูงสุด ${MAX_BACKORDER_IMAGES} รูปต่อรายการ`,
          `Maximum ${MAX_BACKORDER_IMAGES} images per record.`
        )
      );
      return;
    }

    setUploadError(null);
    setUploadingImages(true);
    try {
      const added: string[] = [];
      for (const file of Array.from(fileList).slice(0, remaining)) {
        if (!file.type.startsWith('image/')) continue;
        try {
          const dataUrl = await compressImageFileToDataUrl(file);
          if (dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) {
            added.push(dataUrl);
          }
        } catch {
          // Skip invalid file
        }
      }
      if (added.length > 0) {
        const nextImages = [...currentImages, ...added].slice(0, MAX_BACKORDER_IMAGES);
        await onUpdateBackorderImages(detailRecord, nextImages);
        setSelectedImageIdx(currentImages.length);
      } else {
        setUploadError(
          t(
            'ไม่สามารถเพิ่มรูปภาพได้ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP',
            'Could not add image. Please select a valid JPG, PNG, or WebP file.'
          )
        );
      }
    } finally {
      setUploadingImages(false);
      if (modalImageInputRef.current) modalImageInputRef.current.value = '';
    }
  };

  const handleDeleteRecordImage = async (idxToRemove: number) => {
    if (!detailRecord || !onUpdateBackorderImages) return;
    const currentImages = detailRecord.images || [];
    const nextImages = currentImages.filter((_, i) => i !== idxToRemove);
    setUploadError(null);
    await onUpdateBackorderImages(detailRecord, nextImages);
    setSelectedImageIdx((prev) =>
      nextImages.length === 0 ? 0 : Math.min(prev, nextImages.length - 1)
    );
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
          data-search-input="true"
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
            <div className="hidden lg:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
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
                  {sortedRows.map((row: FlattenedBackorderRow) => {
                    const imgCount = row.record.images?.length || 0;
                    return (
                    <tr
                      key={row.rowKey}
                      onClick={() => openDetailModal(row.record)}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top cursor-pointer"
                    >
                      <td className="p-3 whitespace-nowrap space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatBackorderDateDisplay(row.date, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderRelativeDayLabel(row.date)}
                          {imgCount > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300 border border-slate-200 dark:border-slate-700"
                              title={t(`มีรูปภาพ ${imgCount} รูป`, `${imgCount} image(s)`)}
                            >
                              <ImageIcon className="w-3 h-3" />
                              {imgCount}
                            </span>
                          )}
                        </div>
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet List inside Table View */}
            <div className="lg:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-slate-200 dark:divide-slate-800">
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
                    className="p-3.5 space-y-2 bg-white dark:bg-[#111A29] cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatBackorderDateDisplay(row.date, lang)}
                          </span>
                          {renderRelativeDayLabel(row.date)}
                          {(row.record.images?.length || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300 border border-slate-200 dark:border-slate-700">
                              <ImageIcon className="w-3 h-3" />
                              {row.record.images?.length}
                            </span>
                          )}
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
                    {(row.customerShipping || row.note) && (
                      <div className="pt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
                      <div
                        onClick={() => openDetailModal(row.record)}
                        className="p-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 bg-white dark:bg-[#111A29] cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatBackorderDateDisplay(row.date, lang)}
                            </span>
                            {renderRelativeDayLabel(row.date)}
                            {(row.record.images?.length || 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300 border border-slate-200 dark:border-slate-700">
                                <ImageIcon className="w-3 h-3" />
                                {row.record.images?.length}
                              </span>
                            )}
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
                            <div className="hidden lg:flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditBackorder(row.record);
                                }}
                                aria-label={t('แก้ไขรายการ', 'Edit backorder')}
                                title={t('แก้ไขรายการ', 'Edit')}
                                className="p-1.5 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50"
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

      {/* Backorder Detail & Image Viewer Modal */}
      {detailRecord &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดค้างส่งและรูปภาพ', 'Backorder Details & Images')}
            onClick={closeDetailModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              {/* Modal Header */}
              <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {detailRecord.customerId ? `[${detailRecord.customerId}] ` : ''}
                    {detailRecord.customerName}
                  </h3>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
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
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-0 overflow-y-auto scroll-touch p-4 sm:p-5 space-y-4">
                {/* Images Section (Displayed automatically) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                      <ImageIcon className="w-4 h-4 text-[#16325C] dark:text-sky-400" />
                      <span>{t('รูปภาพรายละเอียด', 'Detail Images')}</span>
                      <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                        ({detailImages.length}/{MAX_BACKORDER_IMAGES})
                      </span>
                    </div>
                    {!readOnly && onUpdateBackorderImages && (
                      <>
                        <input
                          ref={modalImageInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => void handleUploadRecordImages(e.target.files)}
                        />
                        <button
                          type="button"
                          disabled={uploadingImages || detailImages.length >= MAX_BACKORDER_IMAGES}
                          onClick={() => modalImageInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 text-white transition-colors cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {uploadingImages
                              ? t('กำลังอัปโหลด...', 'Uploading...')
                              : t('เพิ่มรูปภาพ', 'Add Image')}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  {uploadError && (
                    <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                      {uploadError}
                    </div>
                  )}

                  {detailImages.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 py-8 px-4 text-center space-y-1.5">
                      <ImageIcon className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('ยังไม่มีรูปภาพแนบสำหรับรายการนี้', 'No images attached to this backorder yet')}
                      </p>
                      {!readOnly && onUpdateBackorderImages && (
                        <button
                          type="button"
                          onClick={() => modalImageInputRef.current?.click()}
                          className="mt-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#16325C] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{t('เลือกรูปภาพ', 'Upload Image')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {/* Main Image Preview */}
                      <div className="relative rounded-xl overflow-hidden bg-slate-900/5 dark:bg-black/40 border border-slate-200 dark:border-slate-700 flex items-center justify-center max-h-[340px]">
                        <img
                          src={detailImages[safeSelectedIdx]}
                          alt={t(
                            `รูปภาพรายละเอียด ${safeSelectedIdx + 1}`,
                            `Detail image ${safeSelectedIdx + 1}`
                          )}
                          onClick={() => setLightboxImage(detailImages[safeSelectedIdx])}
                          className="max-h-[340px] w-full object-contain cursor-zoom-in"
                        />
                        <button
                          type="button"
                          onClick={() => setLightboxImage(detailImages[safeSelectedIdx])}
                          aria-label={t('ขยายดูรูปเต็มจอ', 'View fullscreen')}
                          className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-xs font-medium cursor-pointer"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>{t('ขยาย', 'Zoom')}</span>
                        </button>
                        {!readOnly && onUpdateBackorderImages && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRecordImage(safeSelectedIdx)}
                            aria-label={t('ลบรูปภาพนี้', 'Delete this image')}
                            className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('ลบรูป', 'Remove')}</span>
                          </button>
                        )}
                      </div>

                      {/* Thumbnail Strip */}
                      {detailImages.length > 1 && (
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {detailImages.map((src, idx) => (
                            <button
                              key={`${idx}-${src.slice(-16)}`}
                              type="button"
                              onClick={() => setSelectedImageIdx(idx)}
                              className={`relative shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                                safeSelectedIdx === idx
                                  ? 'border-[#16325C] dark:border-sky-400 ring-2 ring-sky-200 dark:ring-sky-900'
                                  : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={src}
                                alt={t(`รูปย่อ ${idx + 1}`, `Thumbnail ${idx + 1}`)}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Record Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {t('ข้อมูลลูกค้า', 'Customer Information')}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {detailRecord.customerName}
                    </div>
                    {detailRecord.customerAddress && (
                      <div className="text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                        <span>{detailRecord.customerAddress}</span>
                      </div>
                    )}
                    {detailRecord.customerShipping && (
                      <div className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span>{detailRecord.customerShipping}</span>
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {t('รายละเอียดค้างส่ง', 'Backorder Details')}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">{t('วันที่:', 'Date:')}</span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatBackorderDateDisplay(detailRecord.date, lang)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">{t('เลขที่ PO:', 'PO No.:')}</span>
                      <span className="font-mono-nums font-semibold text-slate-900 dark:text-slate-100">
                        {detailRecord.poNumber || '-'}
                      </span>
                    </div>
                    {detailRecord.note && (
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">{t('หมายเหตุ:', 'Note:')}</span>{' '}
                        {detailRecord.note}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t('รายการสินค้าค้างส่ง', 'Backorder Items')} ({detailRecord.items?.length || 0})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detailRecord.items || []).map((item, idx) => {
                      const calc = calculateQuotationLine(item);
                      return (
                        <div
                          key={item.id || `${idx}-${item.code}`}
                          className="p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              <span className="font-mono-nums font-bold text-[#16325C] dark:text-sky-400 mr-1.5">
                                {item.code || `#${idx + 1}`}
                              </span>
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 gap-y-0.5">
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
                          <div className="shrink-0 font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatPrice(calc.lineTotal)} ฿
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {t('ยอดรวมสุทธิ', 'Grand Total')}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-[#16325C] dark:text-sky-400">
                      {formatPrice(detailRecord.grandTotal)} ฿
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2">
                {!readOnly ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailRecord;
                        closeDetailModal();
                        onEditBackorder(target);
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white cursor-pointer"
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
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('ลบ', 'Delete')}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500">{t('ดูอย่างเดียว', 'View Only')}</span>
                )}
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t('ปิด', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Fullscreen Image Lightbox */}
      {lightboxImage &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={t('ดูรูปภาพเต็มจอ', 'Fullscreen Image Preview')}
            onClick={() => setLightboxImage(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label={t('ปิดรูปภาพ', 'Close image')}
              className="absolute top-4 right-4 min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={lightboxImage}
              alt={t('รูปภาพเต็มจอ', 'Fullscreen preview')}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
            />
          </div>,
          document.body
        )}
    </div>
  );
};
