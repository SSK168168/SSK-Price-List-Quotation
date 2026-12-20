import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ImagePlus,
  Lock,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { LocalizedDatePicker } from './LocalizedDatePicker';
import { SwipeableRow } from './SwipeableRow';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  compressImageFileToDataUrl,
  MAX_BACKORDER_IMAGES,
  MAX_IMAGE_DATA_URL_LENGTH,
} from '../shared/imageUpload';
import {
  insertItemAtIndex,
  removeItemWithSnapshot,
  type UndoToastItem,
} from '../shared/undoHelpers';
import {
  computeBackorderGrandTotal,
  createBackorderItemFromProduct,
  formatBackorderDateDisplay,
  getDayDifferenceFromToday,
  getTodayIsoDate,
  pickVisibleCustomerFieldsForBackorder,
  toIsoDateInputValue,
} from '../shared/backorderUtils';
import { getCategoryLabel } from '../shared/i18n';
import {
  isImeComposingEvent,
  moveListIndex,
  shouldAllowHorizontalCellJump,
} from '../shared/keyboardNav';
import {
  calculateQuotationLine,
  detectCategoryCode,
  formatPrice,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  parseQtyValue,
} from '../shared/quotationMath';
import type {
  BackorderItem,
  Customer,
  Product,
  UserRole,
} from '../shared/types';

export interface BackorderDraft {
  id?: string;
  date: string;
  poNumber: string;
  customerId: string;
  customerName: string;
  customerAddress: string;
  customerShipping: string;
  note: string;
  images?: string[];
  items: BackorderItem[];
}

interface BackorderEntryPageProps {
  draft: BackorderDraft;
  isEditingMode: boolean;
  products: Product[];
  customers: Customer[];
  userRole: UserRole;
  savedRecordsCount: number;
  onUpdateDraft: (updater: (prev: BackorderDraft) => BackorderDraft) => void;
  onSaveBackorder: () => Promise<void>;
  onClearBackorder: () => void;
  onExitEditMode: () => void;
  onCreateCustomProduct: (data: Partial<Product>) => Promise<Product | null>;
  onOpenRecordsPage: () => void;
  onAlert: (
    title: string,
    message: string,
    variant?: 'info' | 'success' | 'error' | 'warning'
  ) => void;
  onPushUndo?: (toast: Omit<UndoToastItem, 'id'>) => void;
}

interface NumericInputCellProps {
  value: number;
  disabled?: boolean;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  emptyAsZero?: boolean;
  ariaLabel?: string;
  dataRow?: number;
  dataCol?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  normalizeOnBlur: (raw: string) => number;
  onCommit: (val: number) => void;
}

const NumericInputCell: React.FC<NumericInputCellProps> = ({
  value,
  disabled,
  min,
  max,
  placeholder,
  className,
  emptyAsZero = false,
  ariaLabel,
  dataRow,
  dataCol,
  onKeyDown,
  normalizeOnBlur,
  onCommit,
}) => {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('');

  const externalDisplay =
    emptyAsZero && value === 0 ? '' : String(Number.isFinite(value) ? value : 0);

  return (
    <input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      data-bo-row={dataRow}
      data-bo-col={dataCol}
      value={focused ? text : externalDisplay}
      onFocus={(e) => {
        setFocused(true);
        setText(emptyAsZero && value === 0 ? '' : String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) return;
        setText(raw);
        if (raw === '' || raw === '-' || raw.endsWith('.')) return;
        const parsed = parseFloat(raw);
        if (!Number.isFinite(parsed)) return;
        if (min !== undefined && parsed < min) return;
        if (max !== undefined && parsed > max) return;
        onCommit(parsed);
      }}
      onBlur={() => {
        const normalized = normalizeOnBlur(text);
        setFocused(false);
        onCommit(normalized);
      }}
      onKeyDown={(e) => {
        if (!isImeComposingEvent(e) && e.key === 'Enter') {
          const normalized = normalizeOnBlur(text);
          onCommit(normalized);
          setText(emptyAsZero && normalized === 0 ? '' : String(normalized));
        }
        onKeyDown?.(e);
      }}
      className={className}
    />
  );
};

export const BackorderEntryPage: React.FC<BackorderEntryPageProps> = ({
  draft,
  isEditingMode,
  products,
  customers,
  userRole,
  onUpdateDraft,
  onSaveBackorder,
  onClearBackorder,
  onExitEditMode,
  onCreateCustomProduct,
  onAlert,
  onPushUndo,
}) => {
  const { lang, t } = useLanguage();
  const [custIdSuggestionsOpen, setCustIdSuggestionsOpen] = useState(false);
  const [custIdActiveIdx, setCustIdActiveIdx] = useState(-1);
  const [custNameSuggestionsOpen, setCustNameSuggestionsOpen] = useState(false);
  const [custNameActiveIdx, setCustNameActiveIdx] = useState(-1);

  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productSearchOpen, setProductSearchOpen] = useState(false);
  const [quickAddIdx, setQuickAddIdx] = useState(-1);

  const [allPickerOpen, setAllPickerOpen] = useState(false);
  const [allPickerQuery, setAllPickerQuery] = useState('');
  const [pickerActiveIdx, setPickerActiveIdx] = useState(0);
  const [recentlyPickedIds, setRecentlyPickedIds] = useState<Record<string, boolean>>({});
  const pickTimerRef = useRef<Record<string, number>>({});
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useBackHandler(allPickerOpen, () => setAllPickerOpen(false));
  useBackHandler(customModalOpen, () => setCustomModalOpen(false));

  const draftImages = draft.images || [];

  const handleUploadDraftImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_BACKORDER_IMAGES - draftImages.length;
    if (remaining <= 0) {
      onAlert(
        t('ถึงจำนวนรูปสูงสุดแล้ว', 'Maximum Images Reached'),
        t(
          `สามารถแนบรูปภาพได้สูงสุด ${MAX_BACKORDER_IMAGES} รูปต่อรายการ`,
          `You can attach up to ${MAX_BACKORDER_IMAGES} images per backorder.`
        ),
        'warning'
      );
      return;
    }

    const files = Array.from(fileList).slice(0, remaining);
    setUploadingImages(true);
    try {
      const added: string[] = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        try {
          const dataUrl = await compressImageFileToDataUrl(file);
          if (dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) {
            added.push(dataUrl);
          }
        } catch {
          // Skip unreadable image file
        }
      }
      if (added.length > 0) {
        onUpdateDraft((prev) => ({
          ...prev,
          images: [...(prev.images || []), ...added].slice(0, MAX_BACKORDER_IMAGES),
        }));
      } else {
        onAlert(
          t('ไม่สามารถเพิ่มรูปภาพได้', 'Could Not Add Images'),
          t(
            'กรุณาเลือกไฟล์รูปภาพที่รองรับ (JPG, PNG, WebP)',
            'Please choose a valid image file (JPG, PNG, WebP).'
          ),
          'warning'
        );
      }
    } finally {
      setUploadingImages(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleRemoveDraftImage = (idxToRemove: number) => {
    onUpdateDraft((prev) => ({
      ...prev,
      images: (prev.images || []).filter((_, i) => i !== idxToRemove),
    }));
  };

  // Custom item modal state
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cPkg, setCPkg] = useState('-');
  const [cUnit, setCUnit] = useState('ชิ้น');
  const [cQty, setCQty] = useState('1');
  const [cPrice, setCPrice] = useState('');
  const [cDiscount, setCDiscount] = useState('0%');
  const [cCash, setCCash] = useState('3%');
  const [cDeliveryDate, setCDeliveryDate] = useState('');
  const [cNote, setCNote] = useState('-');
  const [savingCustom, setSavingCustom] = useState(false);

  const custIdItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const custNameItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const quickAddItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pickerItemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const deferredProductQuery = useDeferredValue(productSearchQuery);
  const deferredPickerQuery = useDeferredValue(allPickerQuery);

  const draftCountByCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of draft.items) {
      if (it.code) {
        map.set(it.code, (map.get(it.code) || 0) + 1);
      }
    }
    return map;
  }, [draft.items]);

  const grandTotal = useMemo(
    () => computeBackorderGrandTotal(draft.items),
    [draft.items]
  );

  const matchingCustById = useMemo(() => {
    const kw = draft.customerId.toLowerCase().trim();
    if (!kw) return [];
    return customers.filter((c) => c.code.toLowerCase().includes(kw)).slice(0, 12);
  }, [customers, draft.customerId]);

  const matchingCustByName = useMemo(() => {
    const kw = draft.customerName.toLowerCase().trim();
    if (!kw) return [];
    return customers.filter((c) => c.name.toLowerCase().includes(kw)).slice(0, 12);
  }, [customers, draft.customerName]);

  const productSearchMatches = useMemo(() => {
    const kw = deferredProductQuery.toLowerCase().trim();
    if (!kw) return [];
    return products
      .filter(
        (p) =>
          p.code.toLowerCase().includes(kw) ||
          p.name.toLowerCase().includes(kw) ||
          p.note.toLowerCase().includes(kw)
      )
      .slice(0, 50);
  }, [products, deferredProductQuery]);

  const pickerMatches = useMemo(() => {
    const kw = deferredPickerQuery.toLowerCase().trim();
    if (!kw) return products.slice(0, 100);
    return products
      .filter(
        (p) =>
          p.code.toLowerCase().includes(kw) ||
          p.name.toLowerCase().includes(kw) ||
          p.note.toLowerCase().includes(kw)
      )
      .slice(0, 100);
  }, [products, deferredPickerQuery]);

  useEffect(() => {
    if (!allPickerOpen && !customModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (document.querySelector('[aria-labelledby="dialog-title"]')) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (customModalOpen) setCustomModalOpen(false);
        else if (allPickerOpen) setAllPickerOpen(false);
        return;
      }

      if (allPickerOpen && !customModalOpen) {
        if (e.key === 'ArrowDown') {
          if (pickerMatches.length === 0) return;
          e.preventDefault();
          setPickerActiveIdx((prev) => {
            const next = moveListIndex(prev, 1, pickerMatches.length);
            requestAnimationFrame(() =>
              pickerItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
            );
            return next;
          });
        } else if (e.key === 'ArrowUp') {
          if (pickerMatches.length === 0) return;
          e.preventDefault();
          setPickerActiveIdx((prev) => {
            const next = moveListIndex(prev, -1, pickerMatches.length);
            requestAnimationFrame(() =>
              pickerItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
            );
            return next;
          });
        } else if (e.key === 'Enter') {
          if (e.target instanceof HTMLButtonElement) return;
          const targetIdx = pickerActiveIdx >= 0 ? pickerActiveIdx : 0;
          const item = pickerMatches[targetIdx];
          if (item) {
            e.preventDefault();
            handleAddProduct(item, { fromCatalogModal: true });
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allPickerOpen, customModalOpen, pickerMatches, pickerActiveIdx]);

  const hasPositiveCashRate = (cashPercent: string) =>
    (parseFloat(normalizeCashPercentColumn(cashPercent).replace('%', '')) || 0) > 0;

  const selectCustomer = (c: Customer) => {
    const visibleFields = pickVisibleCustomerFieldsForBackorder(c);
    onUpdateDraft((prev) => ({
      ...prev,
      ...visibleFields,
    }));
    setCustIdSuggestionsOpen(false);
    setCustIdActiveIdx(-1);
    setCustNameSuggestionsOpen(false);
    setCustNameActiveIdx(-1);
  };

  useEffect(() => {
    return () => {
      Object.values(pickTimerRef.current).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const handleAddProduct = (p: Product, options?: { fromCatalogModal?: boolean }) => {
    onUpdateDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        createBackorderItemFromProduct(p, prev.date || getTodayIsoDate(), 1),
      ],
    }));

    if (options?.fromCatalogModal) {
      if (pickTimerRef.current[p.id]) {
        window.clearTimeout(pickTimerRef.current[p.id]);
      }
      setRecentlyPickedIds((prev) => ({ ...prev, [p.id]: true }));
      pickTimerRef.current[p.id] = window.setTimeout(() => {
        setRecentlyPickedIds((prev) => {
          const next = { ...prev };
          delete next[p.id];
          return next;
        });
      }, 950);
    } else {
      setProductSearchQuery('');
      setProductSearchOpen(false);
      setQuickAddIdx(-1);
    }
  };

  const updateItem = (id: string, patch: Partial<BackorderItem>) => {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const toggleItemStatus = (item: BackorderItem) => {
    if (item.statusMode === 'normal') {
      updateItem(item.id, { statusMode: 'free', includeCash: false });
    } else if (item.statusMode === 'free') {
      updateItem(item.id, { statusMode: 'dash', includeCash: false });
    } else {
      updateItem(item.id, { statusMode: 'normal' });
    }
  };

  const removeItem = (id: string) => {
    const snap = removeItemWithSnapshot(draft.items, (it) => it.id === id);
    if (!snap.removed) return;
    const removedItem = snap.removed;
    const removedIdx = snap.removedIndex;
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
    onPushUndo?.({
      message: t(`ลบรายการ "${removedItem.name}" แล้ว`, `Removed "${removedItem.name}"`),
      messageTh: `ลบรายการ "${removedItem.name}" แล้ว`,
      messageEn: `Removed "${removedItem.name}"`,
      durationMs: 6000,
      onUndo: () => {
        onUpdateDraft((prev) => {
          if (prev.items.some((it) => it.id === removedItem.id)) return prev;
          return {
            ...prev,
            items: insertItemAtIndex(prev.items, removedItem, removedIdx),
          };
        });
      },
    });
  };

  const moveItem = (fromIdx: number, direction: -1 | 1) => {
    const toIdx = fromIdx + direction;
    if (fromIdx < 0 || toIdx < 0 || toIdx >= draft.items.length) return;
    const targetItem = draft.items[fromIdx];
    onUpdateDraft((prev) => {
      if (toIdx < 0 || toIdx >= prev.items.length) return prev;
      const next = [...prev.items];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, items: next };
    });
    onPushUndo?.({
      message: t(`ย้ายลำดับ "${targetItem.name}" แล้ว`, `Moved "${targetItem.name}"`),
      messageTh: `ย้ายลำดับ "${targetItem.name}" แล้ว`,
      messageEn: `Moved "${targetItem.name}"`,
      durationMs: 5000,
      onUndo: () => {
        onUpdateDraft((prev) => {
          const currentIdx = prev.items.findIndex((it) => it.id === targetItem.id);
          if (currentIdx === -1) return prev;
          const next = [...prev.items];
          const [moved] = next.splice(currentIdx, 1);
          const safeFrom = Math.max(0, Math.min(next.length, fromIdx));
          next.splice(safeFrom, 0, moved);
          return { ...prev, items: next };
        });
      },
    });
  };

  const focusTableCell = (
    rowIdx: number,
    colIdx: number,
    colDir: 1 | -1 | 0 = 0
  ) => {
    const targetRow = Math.max(0, Math.min(draft.items.length - 1, rowIdx));
    let c = colIdx;
    while (c >= 0 && c <= 9) {
      const el = document.querySelector<HTMLElement>(
        `[data-bo-row="${targetRow}"][data-bo-col="${c}"]`
      );
      if (el && !(el as HTMLInputElement | HTMLButtonElement).disabled) {
        el.focus();
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      if (colDir === 0) break;
      c += colDir;
    }
  };

  const handleTableCellKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    if (isImeComposingEvent(e)) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx < draft.items.length - 1) {
        focusTableCell(rowIdx + 1, colIdx);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIdx > 0) {
        focusTableCell(rowIdx - 1, colIdx);
      }
    } else if (e.key === 'ArrowLeft') {
      if (shouldAllowHorizontalCellJump(e.target, 'left')) {
        e.preventDefault();
        focusTableCell(rowIdx, colIdx - 1, -1);
      }
    } else if (e.key === 'ArrowRight') {
      if (shouldAllowHorizontalCellJump(e.target, 'right')) {
        e.preventDefault();
        focusTableCell(rowIdx, colIdx + 1, 1);
      }
    } else if (e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      if (rowIdx < draft.items.length - 1) {
        focusTableCell(rowIdx + 1, colIdx);
      } else {
        focusTableCell(rowIdx, colIdx + 1, 1);
      }
    }
  };

  const handleSave = async () => {
    if (!draft.customerName.trim()) {
      onAlert(
        t('แจ้งเตือน', 'Notice'),
        t('กรุณาระบุชื่อลูกค้า * ก่อนบันทึก', 'Please enter Customer Name * before saving'),
        'warning'
      );
      return;
    }
    if (!draft.date.trim()) {
      onAlert(
        t('แจ้งเตือน', 'Notice'),
        t('กรุณากำหนดวันที่ก่อนบันทึก', 'Please select a date before saving'),
        'warning'
      );
      return;
    }
    if (draft.items.length === 0) {
      onAlert(
        t('แจ้งเตือน', 'Notice'),
        t('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ', 'Please add at least one item before saving'),
        'warning'
      );
      return;
    }
    setSaving(true);
    try {
      await onSaveBackorder();
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCustomModal = () => {
    setCDeliveryDate(toIsoDateInputValue(draft.date) || getTodayIsoDate());
    setCustomModalOpen(true);
  };

  const handleSaveCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = cCode.trim();
    const name = cName.trim();
    const unit = cUnit.trim();
    const price = parseFloat(cPrice);
    const qty = parseQtyValue(cQty);
    if (!name || !unit || Number.isNaN(price) || price < 0) {
      onAlert(
        t('ข้อมูลไม่ครบถ้วน', 'Incomplete Details'),
        t(
          'กรุณากรอกชื่อสินค้า หน่วยนับ และราคาให้ถูกต้อง',
          'Please enter valid description, unit, and price'
        ),
        'warning'
      );
      return;
    }

    setSavingCustom(true);
    try {
      const canSaveCatalog = userRole === 'Super Admin' || userRole === 'Admin';
      const existingByName = products.find(
        (p) => p.name.trim().toLowerCase() === name.toLowerCase()
      );

      let productToAdd: Product | null = existingByName || null;
      if (!productToAdd && canSaveCatalog) {
        productToAdd = await onCreateCustomProduct({
          code,
          name,
          pkg: cPkg.trim() || '-',
          unit,
          price,
          discount: normalizeDiscountColumn(cDiscount),
          cashPercent: normalizeCashPercentColumn(cCash),
          note: cNote.trim() || '-',
          category: detectCategoryCode(code, name),
        });
      }

      const normalizedCash = normalizeCashPercentColumn(cCash);
      const effectiveDate =
        toIsoDateInputValue(cDeliveryDate) ||
        toIsoDateInputValue(draft.date) ||
        getTodayIsoDate();

      const newItem: BackorderItem = {
        id: `bo-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: productToAdd?.id || `temp-${Date.now()}`,
        code,
        name,
        pkg: cPkg.trim() || '-',
        unit,
        basePrice: price,
        customPrice: price,
        qty,
        customDiscount: normalizeDiscountColumn(cDiscount),
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: normalizedCash,
        note: cNote.trim() || '-',
        deliveryDate: effectiveDate,
      };

      onUpdateDraft((prev) => ({ ...prev, items: [...prev.items, newItem] }));
      setCustomModalOpen(false);
      setCCode('');
      setCName('');
      setCPkg('-');
      setCUnit('ชิ้น');
      setCQty('1');
      setCPrice('');
      setCDiscount('0%');
      setCCash('3%');
      setCDeliveryDate('');
      setCNote('-');
    } finally {
      setSavingCustom(false);
    }
  };

  const dayDiff = getDayDifferenceFromToday(draft.date);

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Top Toolbar */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {isEditingMode
              ? t(`แก้ไขรายการค้างส่ง (${draft.id || ''})`, `Edit Backorder (${draft.id || ''})`)
              : t('รายการค้างส่ง', 'Backorders / Pending Deliveries')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {draft.items.length} {t('รายการสินค้า', 'items')} · {t('ยอดรวม', 'Total')}{' '}
            <strong className="text-slate-900 dark:text-white tabular-nums">
              {formatPrice(grandTotal)} ฿
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>
              {saving
                ? t('กำลังบันทึก...', 'Saving...')
                : isEditingMode
                  ? t('บันทึกการแก้ไข', 'Update Backorder')
                  : t('บันทึกรายการค้างส่ง', 'Save Backorder')}
            </span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="space-y-4 flex-1 min-h-0 overflow-y-auto scroll-touch pr-0.5 sm:pr-1 pb-4">
        {isEditingMode && (
          <div className="bg-slate-100 dark:bg-[#111A29] border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800 dark:text-slate-200">
            <div className="flex items-center gap-2 font-medium">
              <Lock className="w-4 h-4 shrink-0 text-[#16325C] dark:text-sky-400" />
              <span>
                {t('กำลังแก้ไขรายการค้างส่งรหัส', 'Editing Backorder')}{' '}
                <strong className="font-mono-nums">{draft.id}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onExitEditMode}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 font-semibold text-[#16325C] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              {t('ยกเลิกการแก้ไข / สร้างรายการใหม่', 'Exit Edit / New Backorder')}
            </button>
          </div>
        )}

        {/* Customer (ONLY 4 fields) & Order Info */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Customer Information - Strictly ONLY รหัสลูกค้า, ชื่อลูกค้า *, ที่อยู่, การขนส่ง */}
          <div className="lg:col-span-7 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {t('ข้อมูลลูกค้า', 'Customer Information')}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('รหัสลูกค้า', 'Customer ID')}
                </label>
                <input
                  type="text"
                  value={draft.customerId}
                  onFocus={() => setCustIdSuggestionsOpen(true)}
                  onBlur={() => setTimeout(() => setCustIdSuggestionsOpen(false), 180)}
                  onChange={(e) => {
                    onUpdateDraft((p) => ({ ...p, customerId: e.target.value }));
                    setCustIdSuggestionsOpen(true);
                    setCustIdActiveIdx(-1);
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.key === 'Escape') {
                      if (custIdSuggestionsOpen) {
                        e.preventDefault();
                        setCustIdSuggestionsOpen(false);
                        setCustIdActiveIdx(-1);
                      }
                      return;
                    }
                    if (!custIdSuggestionsOpen || matchingCustById.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setCustIdActiveIdx((prev) => {
                        const next = moveListIndex(prev, 1, matchingCustById.length);
                        requestAnimationFrame(() =>
                          custIdItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                        );
                        return next;
                      });
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setCustIdActiveIdx((prev) => {
                        const next = moveListIndex(prev, -1, matchingCustById.length);
                        requestAnimationFrame(() =>
                          custIdItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                        );
                        return next;
                      });
                    } else if (
                      e.key === 'Enter' &&
                      custIdActiveIdx >= 0 &&
                      matchingCustById[custIdActiveIdx]
                    ) {
                      e.preventDefault();
                      selectCustomer(matchingCustById[custIdActiveIdx]);
                    }
                  }}
                  placeholder={t('พิมพ์หรือเลือกรหัสลูกค้า...', 'Type or select customer ID...')}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100"
                />
                {custIdSuggestionsOpen && matchingCustById.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl max-h-52 overflow-y-auto scroll-touch z-30">
                    {matchingCustById.map((c, idx) => (
                      <button
                        key={c.id}
                        ref={(el) => {
                          custIdItemRefs.current[idx] = el;
                        }}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectCustomer(c);
                        }}
                        onClick={() => selectCustomer(c)}
                        className={`w-full min-h-[44px] text-left px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 last:border-b-0 ${
                          custIdActiveIdx === idx ? 'bg-sky-50 dark:bg-sky-950/50' : ''
                        }`}
                      >
                        <div className="font-bold text-[#16325C] dark:text-sky-400">
                          {c.code} · {c.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {c.address || '-'} {c.shipping ? `· ${c.shipping}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('ชื่อลูกค้า *', 'Customer Name *')}
                </label>
                <input
                  type="text"
                  required
                  value={draft.customerName}
                  onFocus={() => setCustNameSuggestionsOpen(true)}
                  onBlur={() => setTimeout(() => setCustNameSuggestionsOpen(false), 180)}
                  onChange={(e) => {
                    onUpdateDraft((p) => ({ ...p, customerName: e.target.value }));
                    setCustNameSuggestionsOpen(true);
                    setCustNameActiveIdx(-1);
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.key === 'Escape') {
                      if (custNameSuggestionsOpen) {
                        e.preventDefault();
                        setCustNameSuggestionsOpen(false);
                        setCustNameActiveIdx(-1);
                      }
                      return;
                    }
                    if (!custNameSuggestionsOpen || matchingCustByName.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setCustNameActiveIdx((prev) => {
                        const next = moveListIndex(prev, 1, matchingCustByName.length);
                        requestAnimationFrame(() =>
                          custNameItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                        );
                        return next;
                      });
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setCustNameActiveIdx((prev) => {
                        const next = moveListIndex(prev, -1, matchingCustByName.length);
                        requestAnimationFrame(() =>
                          custNameItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                        );
                        return next;
                      });
                    } else if (
                      e.key === 'Enter' &&
                      custNameActiveIdx >= 0 &&
                      matchingCustByName[custNameActiveIdx]
                    ) {
                      e.preventDefault();
                      selectCustomer(matchingCustByName[custNameActiveIdx]);
                    }
                  }}
                  placeholder={t('ระบุชื่อร้าน / ลูกค้า *...', 'Enter store / customer name *...')}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100"
                />
                {custNameSuggestionsOpen && matchingCustByName.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl max-h-52 overflow-y-auto scroll-touch z-30">
                    {matchingCustByName.map((c, idx) => (
                      <button
                        key={c.id}
                        ref={(el) => {
                          custNameItemRefs.current[idx] = el;
                        }}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectCustomer(c);
                        }}
                        onClick={() => selectCustomer(c)}
                        className={`w-full min-h-[44px] text-left px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 last:border-b-0 ${
                          custNameActiveIdx === idx ? 'bg-sky-50 dark:bg-sky-950/50' : ''
                        }`}
                      >
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          [{c.code}] {c.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {c.address || '-'} {c.shipping ? `· ${c.shipping}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('ที่อยู่', 'Address')}
              </label>
              <textarea
                rows={2}
                value={draft.customerAddress}
                onChange={(e) =>
                  onUpdateDraft((p) => ({ ...p, customerAddress: e.target.value }))
                }
                placeholder={t('ระบุที่อยู่จัดส่ง...', 'Enter customer address...')}
                className="w-full bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('การขนส่ง (สามารถแก้ไขได้)', 'Shipping (Editable)')}
              </label>
              <input
                type="text"
                value={draft.customerShipping}
                onChange={(e) =>
                  onUpdateDraft((p) => ({ ...p, customerShipping: e.target.value }))
                }
                placeholder={t('ระบุขนส่ง / วิธีจัดส่ง...', 'Logistics / delivery method...')}
                className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Order Date, PO Number & Note */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {t('รายละเอียดค้างส่ง', 'Backorder Details')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bo-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('วันที่ *', 'Date *')}
                </label>
                <div className="relative">
                  <LocalizedDatePicker
                    id="bo-date"
                    value={toIsoDateInputValue(draft.date) || draft.date}
                    onChange={(nextDate) => {
                      onUpdateDraft((p) => ({ ...p, date: nextDate }));
                    }}
                    ariaLabel={t('วันที่', 'Date')}
                    className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                {draft.date && (
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span className="tabular-nums">{formatBackorderDateDisplay(draft.date, lang)}</span>
                    {dayDiff !== null && (
                      <span
                        className={`font-semibold ${
                          dayDiff === 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : dayDiff > 0
                              ? 'text-[#16325C] dark:text-sky-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        ·{' '}
                        {dayDiff === 0
                          ? t('วันนี้', 'Today')
                          : dayDiff > 0
                            ? t(`อีก ${dayDiff} วัน`, `In ${dayDiff}d`)
                            : t(`เลยกำหนด ${Math.abs(dayDiff)} วัน`, `${Math.abs(dayDiff)}d ago`)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="bo-po"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('เลขที่ PO', 'PO Number')}
                </label>
                <input
                  id="bo-po"
                  type="text"
                  value={draft.poNumber}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, poNumber: e.target.value }))
                  }
                  placeholder={t('กรอกเลขที่ PO...', 'Enter PO number...')}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="bo-note"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t('หมายเหตุ', 'Note')}
              </label>
              <textarea
                id="bo-note"
                rows={3}
                value={draft.note}
                onChange={(e) =>
                  onUpdateDraft((p) => ({ ...p, note: e.target.value }))
                }
                placeholder={t('ระบุหมายเหตุเพิ่มเติม...', 'Add delivery or item remarks...')}
                className="w-full bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('รูปภาพแนบ', 'Attached Images')}{' '}
                  <span className="text-[11px] font-normal text-slate-400 tabular-nums">
                    ({draftImages.length}/{MAX_BACKORDER_IMAGES})
                  </span>
                </label>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleUploadDraftImages(e.target.files)}
                />
                <button
                  type="button"
                  disabled={uploadingImages || draftImages.length >= MAX_BACKORDER_IMAGES}
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-[#16325C] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {uploadingImages
                      ? t('กำลังอัปโหลด...', 'Uploading...')
                      : t('เพิ่มรูปภาพ', 'Add Images')}
                  </span>
                </button>
              </div>
              {draftImages.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {draftImages.map((src, idx) => (
                    <div
                      key={`${idx}-${src.slice(-16)}`}
                      className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900"
                    >
                      <img
                        src={src}
                        alt={t(`รูปแนบ ${idx + 1}`, `Attachment ${idx + 1}`)}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftImage(idx)}
                        aria-label={t(`ลบรูปภาพ ${idx + 1}`, `Remove image ${idx + 1}`)}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800">
              {t(
                'ร้านค้าเดียวกันสามารถเพิ่มสินค้าหลายวันส่งได้ โดยปรับ "วันส่ง" ในแต่ละรายการสินค้า หรือบันทึกแยกตามเลขที่ PO/วันที่ได้',
                'You can assign different delivery dates per item row below or save separate records for the same store.'
              )}
            </div>
          </div>
        </div>

        {/* Add Product Bar (identical to QuotationPage) */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={productSearchQuery}
              onFocus={() => setProductSearchOpen(true)}
              onBlur={() => setTimeout(() => setProductSearchOpen(false), 180)}
              onChange={(e) => {
                setProductSearchQuery(e.target.value);
                setProductSearchOpen(true);
                setQuickAddIdx(0);
              }}
              onKeyDown={(e) => {
                if (isImeComposingEvent(e)) return;
                if (e.key === 'Escape') {
                  e.preventDefault();
                  if (productSearchOpen) {
                    setProductSearchOpen(false);
                    setQuickAddIdx(-1);
                  } else if (productSearchQuery) {
                    setProductSearchQuery('');
                  }
                  return;
                }
                if (!productSearchQuery.trim() || productSearchMatches.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setProductSearchOpen(true);
                  setQuickAddIdx((prev) => {
                    const next = moveListIndex(prev, 1, productSearchMatches.length);
                    requestAnimationFrame(() =>
                      quickAddItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                    );
                    return next;
                  });
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setProductSearchOpen(true);
                  setQuickAddIdx((prev) => {
                    const next = moveListIndex(prev, -1, productSearchMatches.length);
                    requestAnimationFrame(() =>
                      quickAddItemRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                    );
                    return next;
                  });
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const picked = productSearchMatches[quickAddIdx >= 0 ? quickAddIdx : 0];
                  if (picked) handleAddProduct(picked);
                }
              }}
              placeholder={t(
                'พิมพ์รหัสหรือชื่อสินค้าเพื่อดึงจากรายการสินค้า...',
                'Search product code or name from catalog...'
              )}
              className="w-full min-h-[44px] sm:min-h-[40px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-10 pr-10 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100"
            />
            {productSearchQuery && (
              <button
                type="button"
                onClick={() => {
                  setProductSearchQuery('');
                  setProductSearchOpen(false);
                  setQuickAddIdx(-1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {productSearchOpen && productSearchQuery.trim() && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl max-h-72 overflow-y-auto scroll-touch z-30">
                {productSearchMatches.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400 text-center">
                    {t('ไม่พบสินค้าที่ตรงกับคำค้นหา', 'No matching products found')}
                  </div>
                ) : (
                  productSearchMatches.map((p, idx) => (
                    <button
                      key={p.id}
                      ref={(el) => {
                        quickAddItemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleAddProduct(p);
                      }}
                      onClick={() => handleAddProduct(p)}
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 last:border-b-0 ${
                        quickAddIdx === idx ? 'bg-sky-50 dark:bg-sky-950/50' : ''
                      }`}
                    >
                      <div className="text-xs font-bold text-[#16325C] dark:text-sky-400">
                        [{p.code}] {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {t('ราคา:', 'Price:')} {formatPrice(p.price)} ฿ / {p.unit} ·{' '}
                        {t('ส่วนลด:', 'Disc:')} {p.discount} · {t('เงินสด:', 'Cash:')}{' '}
                        {p.cashPercent}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
            <button
              type="button"
              onClick={() => {
                setAllPickerQuery('');
                setPickerActiveIdx(0);
                setAllPickerOpen(true);
              }}
              className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{t('ค้นหาสินค้าทั้งหมด', 'Browse Catalog')}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCustomModal}
              className="min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('เพิ่มสินค้าเอง', 'Custom Item')}</span>
            </button>
            <button
              type="button"
              onClick={onClearBackorder}
              className="min-h-[42px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('ล้างรายการ', 'Clear Items')}</span>
            </button>
          </div>
        </div>

        {/* Editable Items Table (Desktop) + Mobile Cards */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {draft.items.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400 dark:text-slate-500 px-4">
              {t(
                'ยังไม่มีรายการสินค้าค้างส่ง · ค้นหาจากช่องด้านบน หรือกด "เพิ่มสินค้าเอง"',
                'No backorder items yet · Search catalog above or click "Custom Item"'
              )}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-700 dark:text-slate-300">
                      <th className="p-3 text-center w-10 whitespace-nowrap">No.</th>
                      <th className="p-3 whitespace-nowrap">{t('รหัสสินค้า', 'Code')}</th>
                      <th className="p-3 min-w-[200px]">{t('รายละเอียดสินค้า', 'Description')}</th>
                      <th className="p-3 whitespace-nowrap w-36">{t('วันส่งรายการนี้', 'Item Date')}</th>
                      <th className="p-3 text-center w-22 whitespace-nowrap">{t('จำนวน', 'Qty')}</th>
                      <th className="p-3 text-center w-20 whitespace-nowrap">{t('หน่วย', 'Unit')}</th>
                      <th className="p-3 text-right w-28 whitespace-nowrap">{t('ราคา', 'Price')}</th>
                      <th className="p-3 text-center w-24 whitespace-nowrap">{t('ส่วนลด', 'Discount')}</th>
                      <th className="p-3 text-center w-22 whitespace-nowrap">{t('ลดพิเศษ %', 'Extra %')}</th>
                      <th className="p-3 text-center w-20 whitespace-nowrap">{t('สถานะ', 'Status')}</th>
                      <th className="p-3 text-center w-16 whitespace-nowrap">{t('เงินสด', 'Cash')}</th>
                      <th className="p-3 text-right w-28 whitespace-nowrap">{t('จำนวนเงิน', 'Amount')}</th>
                      <th className="p-3 text-center w-24 whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {draft.items.map((item, idx) => {
                      const calc = calculateQuotationLine(item);
                      const disabled = item.statusMode !== 'normal';
                      const cashRate =
                        parseFloat(
                          normalizeCashPercentColumn(item.cashPercent).replace('%', '')
                        ) || 0;
                      const displayedPrice =
                        item.statusMode === 'free'
                          ? item.basePrice
                          : item.statusMode === 'dash'
                            ? 0
                            : item.customPrice;

                      return (
                        <tr key={item.id} className="align-middle">
                          <td className="p-2.5 text-center font-medium tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 font-mono-nums font-semibold text-[#16325C] dark:text-sky-400 whitespace-nowrap">
                            {item.code}
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              data-bo-row={idx}
                              data-bo-col={0}
                              value={item.name}
                              onChange={(e) => updateItem(item.id, { name: e.target.value })}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 0)}
                              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <LocalizedDatePicker
                              compact
                              dataBoRow={idx}
                              dataBoCol={1}
                              value={
                                toIsoDateInputValue(item.deliveryDate || draft.date) ||
                                item.deliveryDate ||
                                draft.date
                              }
                              onChange={(nextDate) =>
                                updateItem(item.id, { deliveryDate: nextDate })
                              }
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 1)}
                              ariaLabel={t(`วันส่ง ${item.name}`, `Delivery date ${item.name}`)}
                              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <NumericInputCell
                              value={item.qty}
                              min={0.01}
                              dataRow={idx}
                              dataCol={2}
                              ariaLabel={t(`จำนวน ${item.name}`, `Quantity ${item.name}`)}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 2)}
                              normalizeOnBlur={(raw) => parseQtyValue(raw)}
                              onCommit={(val) => updateItem(item.id, { qty: val })}
                              className="w-full text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              data-bo-row={idx}
                              data-bo-col={3}
                              value={item.unit}
                              onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 3)}
                              className="w-full text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <NumericInputCell
                              value={displayedPrice}
                              disabled={disabled}
                              min={0}
                              dataRow={idx}
                              dataCol={4}
                              ariaLabel={t(`ราคา ${item.name}`, `Price ${item.name}`)}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 4)}
                              normalizeOnBlur={(raw) => {
                                const n = parseFloat(raw);
                                return Number.isFinite(n) ? Math.max(0, n) : 0;
                              }}
                              onCommit={(val) => updateItem(item.id, { customPrice: val })}
                              className="w-full text-right bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold tabular-nums disabled:opacity-50 text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              disabled={disabled}
                              data-bo-row={idx}
                              data-bo-col={5}
                              value={
                                item.statusMode === 'free'
                                  ? '100%'
                                  : item.statusMode === 'dash'
                                    ? '-'
                                    : item.customDiscount
                              }
                              onChange={(e) =>
                                updateItem(item.id, { customDiscount: e.target.value })
                              }
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 5)}
                              className="w-full text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs disabled:opacity-50 text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5">
                            <NumericInputCell
                              value={item.itemDiscVal}
                              disabled={disabled}
                              min={0}
                              max={100}
                              emptyAsZero
                              placeholder="0"
                              dataRow={idx}
                              dataCol={6}
                              ariaLabel={t(`ลดพิเศษ ${item.name}`, `Extra discount ${item.name}`)}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 6)}
                              normalizeOnBlur={(raw) => {
                                const n = parseFloat(raw);
                                return Number.isFinite(n)
                                  ? Math.min(100, Math.max(0, n))
                                  : 0;
                              }}
                              onCommit={(val) => updateItem(item.id, { itemDiscVal: val })}
                              className="w-full text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs tabular-nums disabled:opacity-50 text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              data-bo-row={idx}
                              data-bo-col={7}
                              onClick={() => toggleItemStatus(item)}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 7)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                                item.statusMode === 'free'
                                  ? 'bg-emerald-600 text-white'
                                  : item.statusMode === 'dash'
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {item.statusMode === 'free'
                                ? t('แถม', 'Free')
                                : item.statusMode === 'dash'
                                  ? '-'
                                  : t('ปกติ', 'Normal')}
                            </button>
                          </td>
                          <td className="p-2.5 text-center">
                            <input
                              type="checkbox"
                              data-bo-row={idx}
                              data-bo-col={8}
                              disabled={disabled || cashRate <= 0}
                              checked={cashRate > 0 && item.includeCash}
                              onChange={(e) =>
                                updateItem(item.id, { includeCash: e.target.checked })
                              }
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 8)}
                              aria-label={t(`คิดส่วนลดเงินสด ${item.name}`, `Cash discount ${item.name}`)}
                              className="w-4 h-4 rounded text-emerald-600 disabled:opacity-40"
                            />
                          </td>
                          <td className="p-2.5 text-right font-bold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                            {formatPrice(calc.lineTotal)}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="inline-flex items-center justify-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveItem(idx, -1)}
                                title={t('ย้ายขึ้น', 'Move up')}
                                aria-label={t(`ย้าย ${item.name} ขึ้น`, `Move ${item.name} up`)}
                                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === draft.items.length - 1}
                                onClick={() => moveItem(idx, 1)}
                                title={t('ย้ายลง', 'Move down')}
                                aria-label={t(`ย้าย ${item.name} ลง`, `Move ${item.name} down`)}
                                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                data-bo-row={idx}
                                data-bo-col={9}
                                onClick={() => removeItem(item.id)}
                                onKeyDown={(e) => handleTableCellKeyDown(e, idx, 9)}
                                aria-label={t(`ลบ ${item.name}`, `Remove ${item.name}`)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {draft.items.map((item, idx) => {
                  const calc = calculateQuotationLine(item);
                  const disabled = item.statusMode !== 'normal';
                  const cashRate =
                    parseFloat(
                      normalizeCashPercentColumn(item.cashPercent).replace('%', '')
                    ) || 0;
                  const displayedPrice =
                    item.statusMode === 'free'
                      ? item.basePrice
                      : item.statusMode === 'dash'
                        ? 0
                        : item.customPrice;

                  return (
                    <SwipeableRow
                      key={item.id}
                      actions={[
                        ...(idx > 0
                          ? [
                              {
                                label: t('ขึ้น', 'Up'),
                                icon: <ArrowUp className="w-4 h-4" />,
                                tone: 'neutral' as const,
                                onClick: () => moveItem(idx, -1),
                              },
                            ]
                          : []),
                        {
                          label: t('ลบ', 'Remove'),
                          icon: <Trash2 className="w-4 h-4" />,
                          tone: 'danger' as const,
                          onClick: () => removeItem(item.id),
                        },
                      ]}
                    >
                    <div className="p-3.5 space-y-2.5 bg-white dark:bg-[#111A29]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-nums font-bold text-[#16325C] dark:text-sky-400">
                          #{idx + 1} · {item.code}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatPrice(calc.lineTotal)} ฿
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={t(`ลบ ${item.name}`, `Remove ${item.name}`)}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-rose-600 bg-rose-50 dark:bg-rose-950/60"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => updateItem(item.id, { name: e.target.value })}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-base sm:text-sm font-medium text-slate-900 dark:text-slate-100"
                      />

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                          {t('วันส่งรายการนี้', 'Item Delivery Date')}
                        </label>
                        <LocalizedDatePicker
                          value={
                            toIsoDateInputValue(item.deliveryDate || draft.date) ||
                            item.deliveryDate ||
                            draft.date
                          }
                          onChange={(nextDate) =>
                            updateItem(item.id, { deliveryDate: nextDate })
                          }
                          ariaLabel={t(`วันส่ง ${item.name}`, `Delivery date ${item.name}`)}
                          className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {t('จำนวน', 'Qty')}
                          </label>
                          <NumericInputCell
                            value={item.qty}
                            min={0.01}
                            ariaLabel={t(`จำนวน ${item.name}`, `Quantity ${item.name}`)}
                            normalizeOnBlur={(raw) => parseQtyValue(raw)}
                            onCommit={(val) => updateItem(item.id, { qty: val })}
                            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base sm:text-sm text-center font-bold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {t('หน่วย', 'Unit')}
                          </label>
                          <input
                            type="text"
                            value={item.unit}
                            onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base sm:text-sm text-center"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {t('ราคา', 'Price')}
                          </label>
                          <NumericInputCell
                            value={displayedPrice}
                            disabled={disabled}
                            min={0}
                            ariaLabel={t(`ราคา ${item.name}`, `Price ${item.name}`)}
                            normalizeOnBlur={(raw) => {
                              const n = parseFloat(raw);
                              return Number.isFinite(n) ? Math.max(0, n) : 0;
                            }}
                            onCommit={(val) => updateItem(item.id, { customPrice: val })}
                            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base sm:text-sm text-right font-bold tabular-nums disabled:opacity-50"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {t('ส่วนลด', 'Discount')}
                          </label>
                          <input
                            type="text"
                            disabled={disabled}
                            value={
                              item.statusMode === 'free'
                                ? '100%'
                                : item.statusMode === 'dash'
                                  ? '-'
                                  : item.customDiscount
                            }
                            onChange={(e) =>
                              updateItem(item.id, { customDiscount: e.target.value })
                            }
                            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-center disabled:opacity-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                            {t('ลดพิเศษ %', 'Extra %')}
                          </label>
                          <NumericInputCell
                            value={item.itemDiscVal}
                            disabled={disabled}
                            min={0}
                            max={100}
                            emptyAsZero
                            placeholder="0"
                            ariaLabel={t(`ลดพิเศษ ${item.name}`, `Extra discount ${item.name}`)}
                            normalizeOnBlur={(raw) => {
                              const n = parseFloat(raw);
                              return Number.isFinite(n)
                                ? Math.min(100, Math.max(0, n))
                                : 0;
                            }}
                            onCommit={(val) => updateItem(item.id, { itemDiscVal: val })}
                            className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-center tabular-nums disabled:opacity-50"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 items-stretch">
                        <button
                          type="button"
                          onClick={() => toggleItemStatus(item)}
                          className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                            item.statusMode === 'free'
                              ? 'bg-emerald-600 text-white'
                              : item.statusMode === 'dash'
                                ? 'bg-amber-500 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span className="opacity-75">{t('สถานะ:', 'Status:')}</span>
                          <span>
                            {item.statusMode === 'free'
                              ? t('แถม', 'Free')
                              : item.statusMode === 'dash'
                                ? '-'
                                : t('ปกติ', 'Normal')}
                          </span>
                        </button>
                        <label
                          className={`min-h-[42px] flex items-center justify-between gap-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] ${
                            disabled || cashRate <= 0
                              ? 'opacity-50 cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                        >
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {hasPositiveCashRate(item.cashPercent)
                              ? t(`เงินสด (${item.cashPercent})`, `Cash (${item.cashPercent})`)
                              : t('ไม่มีเงินสด', 'No Cash Disc.')}
                          </span>
                          <input
                            type="checkbox"
                            disabled={disabled || cashRate <= 0}
                            checked={cashRate > 0 && item.includeCash}
                            onChange={(e) =>
                              updateItem(item.id, { includeCash: e.target.checked })
                            }
                            className="w-4 h-4 rounded text-emerald-600"
                          />
                        </label>
                      </div>
                    </div>
                    </SwipeableRow>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Summary Footer Card */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {t('จำนวนรายการทั้งหมด', 'Total Line Items')}:{' '}
            <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
              {draft.items.length}
            </strong>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-4">
            <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {t('มูลค่าค้างส่งสุทธิ', 'Net Backorder Total')}
            </span>
            <span className="text-lg font-bold tabular-nums text-[#16325C] dark:text-sky-400">
              {formatPrice(grandTotal)} ฿
            </span>
          </div>
        </div>
      </div>

      {/* Browse All Products Modal */}
      {allPickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('ค้นหาสินค้าทั้งหมด', 'Browse All Products')}
            onClick={() => setAllPickerOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center flex-wrap gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {t('เลือกสินค้าจากรายการสินค้า', 'Select Product from Catalog')}
                  </h3>
                  {draft.items.length > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-100 dark:bg-sky-900/50 text-[#16325C] dark:text-sky-300 tabular-nums shrink-0">
                      {t(`ในรายการ ${draft.items.length} รายการ`, `${draft.items.length} selected`)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAllPickerOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="shrink-0 p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800">
                <input
                  type="text"
                  autoFocus
                  value={allPickerQuery}
                  onChange={(e) => {
                    setAllPickerQuery(e.target.value);
                    setPickerActiveIdx(0);
                  }}
                  placeholder={t(
                    'พิมพ์ค้นหารหัส หรือรายละเอียดสินค้า...',
                    'Search by code or description...'
                  )}
                  className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch divide-y divide-slate-100 dark:divide-slate-800 p-2">
                {pickerMatches.map((p, idx) => {
                  const isRecentlyPicked = Boolean(recentlyPickedIds[p.id]);
                  const inDraftCount = draftCountByCode.get(p.code) || 0;
                  return (
                    <div
                      key={p.id}
                      ref={(el) => {
                        pickerItemRefs.current[idx] = el;
                      }}
                      onClick={() => handleAddProduct(p, { fromCatalogModal: true })}
                      className={`p-2.5 sm:p-3 flex items-center justify-between gap-2.5 sm:gap-3 rounded-lg transition-all duration-150 cursor-pointer ${
                        isRecentlyPicked
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 ring-1 ring-inset ring-emerald-400/70'
                          : pickerActiveIdx === idx
                            ? 'bg-sky-50/90 dark:bg-sky-950/40 ring-1 ring-inset ring-[#16325C]/40 dark:ring-sky-400/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-xs font-bold text-[#16325C] dark:text-sky-400">
                            {p.code} · {p.unit}
                          </span>
                          {inDraftCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold tabular-nums">
                              <Check className="w-3 h-3" />
                              {t(`ในใบนี้ x${inDraftCount}`, `In draft x${inDraftCount}`)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 break-words leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums break-words">
                          {t('ราคา:', 'Price:')} {formatPrice(p.price)} ฿ · {t('ส่วนลด:', 'Disc:')}{' '}
                          {p.discount} · {t('เงินสด:', 'Cash:')} {p.cashPercent}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddProduct(p, { fromCatalogModal: true });
                        }}
                        className={`min-h-[40px] min-w-[74px] sm:min-w-[88px] px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1 transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                          isRecentlyPicked
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white'
                        }`}
                      >
                        {isRecentlyPicked ? (
                          <>
                            <Check className="w-4 h-4 animate-pop-check shrink-0" />
                            <span>{t('เพิ่มแล้ว', 'Added')}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('เลือก', 'Select')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="shrink-0 px-3.5 sm:px-4 py-2.5 sm:py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate min-w-0">
                  {t('คลิกเลือกสินค้าได้หลายรายการต่อเนื่อง', 'Click items to add continuously')}
                </span>
                <button
                  type="button"
                  onClick={() => setAllPickerOpen(false)}
                  className="shrink-0 min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {t('เสร็จสิ้น', 'Done')} ({draft.items.length})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Custom Item Modal */}
      {customModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('เพิ่มสินค้าเอง', 'Add Custom Item')}
          >
            <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate min-w-0">
                  {t('เพิ่มสินค้าเอง (กำหนดเอง)', 'Add Custom Item')}
                </h3>
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={handleSaveCustomItem}
                className="flex flex-col flex-1 min-h-0 overflow-hidden"
              >
                <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-3 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('รหัสสินค้า', 'Product Code')}
                    </label>
                    <input
                      type="text"
                      value={cCode}
                      onChange={(e) => setCCode(e.target.value)}
                      placeholder={t('เช่น 01-01-9999 (เว้นว่างได้)', 'e.g. 01-01-9999 (optional)')}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('รายละเอียดสินค้า *', 'Description *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder={t('ชื่อสินค้าหรือรายละเอียด', 'Product name or specification')}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                    {t('หมวดหมู่อัตโนมัติ:', 'Auto-detected Category:')}{' '}
                    <strong className="text-[#16325C] dark:text-sky-400">
                      {getCategoryLabel(detectCategoryCode(cCode, cName), lang).label}
                    </strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('วันส่งรายการนี้', 'Item Delivery Date')}
                      </label>
                      <LocalizedDatePicker
                        value={cDeliveryDate}
                        onChange={(nextDate) => setCDeliveryDate(nextDate)}
                        ariaLabel={t('วันส่งรายการนี้', 'Item Delivery Date')}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('หน่วยนับ *', 'Unit *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={cUnit}
                        onChange={(e) => setCUnit(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('จำนวน *', 'Qty *')}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={cQty}
                        onChange={(e) => setCQty(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('ราคา *', 'Price *')}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={cPrice}
                        onChange={(e) => setCPrice(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('ส่วนลด', 'Discount')}
                      </label>
                      <input
                        type="text"
                        value={cDiscount}
                        onChange={(e) => setCDiscount(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('บรรจุ/ลัง', 'Packing')}
                      </label>
                      <input
                        type="text"
                        value={cPkg}
                        onChange={(e) => setCPkg(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('เงินสด (%)', 'Cash (%)')}
                      </label>
                      <input
                        type="text"
                        value={cCash}
                        onChange={(e) => setCCash(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('หมายเหตุ', 'Notes')}
                      </label>
                      <input
                        type="text"
                        value={cNote}
                        onChange={(e) => setCNote(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="shrink-0 grid grid-cols-2 sm:flex sm:justify-end gap-2 px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCustomModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingCustom}
                    className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                  >
                    {savingCustom ? t('กำลังเพิ่ม...', 'Adding...') : t('เพิ่มรายการ', 'Add Item')}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
