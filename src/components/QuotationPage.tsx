import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, // [PROMO_HINT]
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Clock,
  Eye,
  FileImage,
  Gift, // [PROMO_HINT]
  Lock,
  Minus, // [PROMO_HINT]
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Share2,
  Tag, // [PROMO_HINT]
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  renderElementToImageAsset,
  triggerExportBlobDownload,
} from '../services/imageExportClient';
import { SaveImageModal } from './SaveImageModal';
import { SwipeableRow } from './SwipeableRow';
import { useBackHandler } from '../hooks/useBackHandler';
import { getCategoryLabel } from '../shared/i18n';
import {
  buildExportFilename,
  buildQuotationExportTitle,
  getExportMimeType,
  printWithQuotationTitle,
} from '../shared/exportImage';
import {
  insertItemAtIndex,
  removeItemWithSnapshot,
  type UndoToastItem,
} from '../shared/undoHelpers';
import {
  isImeComposingEvent,
  isTopmostDialog,
  moveListIndex,
  shouldAllowHorizontalCellJump,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import {
  calculateQuotationLine,
  calculateQuotationTotals,
  computeExpiryDateLabel,
  createQuotationItemFromProduct,
  detectCategoryCode,
  formatPrice,
  getQuotationWords,
  isCashEligibleTerm,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeValidDaysValue,
  parseQtyValue,
} from '../shared/quotationMath';
import { findMatchingCustomer } from '../shared/customerUtils';
import {
  filterCustomerPastQuotations,
  findCustomerPriceHistoryByCode,
  normalizeItemCodeKey,
  type CustomerItemPriceHistoryEntry,
} from '../shared/quotationHistoryHelpers';
import {
  canUseSmartPriceSearch,
  findProductMatchesWithLimit,
  rankSmartProductMatches,
} from '../shared/smartSearch';
// [PROMO_HINT_START]
import {
  buildPackAdjustmentNotice,
  buildPromoFreeRowId,
  buildUnitBahtBadge,
  computeUnitBahtProjection,
  doesFreeRowMatchMainItem,
  evaluatePromoForItem,
  findMandatoryPackMismatches,
  formatPromoNumCompact,
  formatPromoPrice2,
  getInitialPromoPackQty,
  getPromoFreeParentId,
  isAutoPromoFreeRowId,
  isQtyMultipleOfPack,
  parseBaseDiscountInfo,
  parseMandatoryPackRule,
  reconcilePromoItems,
  resolveTieredPercentStrategy,
  snapQtyToPack,
  stepQtyByPack,
  type MandatoryPackMismatch,
  type MandatoryPackRule,
  type PromoDiscountRule,
  type PromoEvaluation,
  type PromoItemTracking,
  type PromoNotice,
} from '../shared/promoHint';
// [PROMO_HINT_END]
import {
  detectProductNoteAlert,
  hasMeaningfulQuotationDraft,
  type ProductNoteAlert,
} from '../shared/quotationDraftHelpers';
import type {
  Customer,
  Product,
  QuotationDraft,
  QuotationItem,
  QuotationRecord,
  UserRole,
} from '../shared/types';
import { ItemPriceHistoryModal } from './ItemPriceHistoryModal';
import { QuotationA4Sheet } from './QuotationA4Sheet';
import { ResponsiveA4Preview } from './ResponsiveA4Preview';

export type { QuotationDraft };

interface QuotationPageProps {
  draft: QuotationDraft;
  isEditingMode: boolean;
  products: Product[];
  customers: Customer[];
  quotations?: QuotationRecord[];
  userRole: UserRole;
  draftRestoredAt?: string | null;
  lastAutoSavedAt?: string | null;
  onDismissRestoredBanner?: () => void;
  onUpdateDraft: (updater: (prev: QuotationDraft) => QuotationDraft) => void;
  onSaveQuotation: () => Promise<void>;
  onClearQuotation: () => void;
  onExitEditMode: () => void;
  onCreateCustomProduct: (data: Partial<Product>) => Promise<Product | null>;
  onAlert: (title: string, message: string, variant?: 'info' | 'success' | 'error' | 'warning') => void;
  onPushUndo?: (toast: Omit<UndoToastItem, 'id'>) => void;
}

interface NumericInputCellProps {
  value: number;
  disabled?: boolean;
  step?: string;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  emptyAsZero?: boolean;
  commitOnType?: boolean; // [PROMO_HINT]
  ariaLabel?: string;
  dataQtRow?: number;
  dataQtCol?: number;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  normalizeOnBlur: (raw: string) => number;
  onCommit: (val: number) => number | void;
}

const NumericInputCell: React.FC<NumericInputCellProps> = ({
  value,
  disabled,
  min,
  max,
  placeholder,
  className,
  emptyAsZero = false,
  commitOnType = true,
  ariaLabel,
  dataQtRow,
  dataQtCol,
  onKeyDown,
  normalizeOnBlur,
  onCommit,
}) => {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('');
  const lastTextRef = useRef('');
  const dirtyRef = useRef(false);
  const skipNextBlurRef = useRef(false);

  const externalDisplay =
    emptyAsZero && value === 0 ? '' : String(Number.isFinite(value) ? value : 0);

  return (
    <input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      data-qt-row={dataQtRow}
      data-qt-col={dataQtCol}
      value={focused ? text : externalDisplay}
      onFocus={(e) => {
        const initText = emptyAsZero && value === 0 ? '' : String(value);
        setFocused(true);
        setText(initText);
        lastTextRef.current = initText;
        dirtyRef.current = false;
        skipNextBlurRef.current = false;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) return;
        setText(raw);
        lastTextRef.current = raw;
        dirtyRef.current = true;
        skipNextBlurRef.current = false;
        if (!commitOnType) return;
        if (raw === '' || raw === '-' || raw.endsWith('.')) return;
        const parsed = parseFloat(raw);
        if (!Number.isFinite(parsed)) return;
        if (min !== undefined && parsed < min) return;
        if (max !== undefined && parsed > max) return;
        onCommit(parsed);
      }}
      onBlur={() => {
        setFocused(false);
        if (skipNextBlurRef.current) {
          skipNextBlurRef.current = false;
          return;
        }
        if (!dirtyRef.current) return;
        dirtyRef.current = false;
        const normalized = normalizeOnBlur(lastTextRef.current);
        onCommit(normalized);
      }}
      onKeyDown={(e) => {
        if (!isImeComposingEvent(e) && e.key === 'Enter') {
          if (commitOnType || dirtyRef.current) {
            const normalized = normalizeOnBlur(lastTextRef.current);
            const result = onCommit(normalized);
            const finalVal =
              typeof result === 'number' && Number.isFinite(result) ? result : normalized;
            const nextStr = emptyAsZero && finalVal === 0 ? '' : String(finalVal);
            lastTextRef.current = nextStr;
            setText(nextStr);
            dirtyRef.current = false;
          }
          skipNextBlurRef.current = true;
        }
        onKeyDown?.(e);
      }}
      className={className}
    />
  );
};

export const QuotationPage: React.FC<QuotationPageProps> = ({
  draft,
  isEditingMode,
  products,
  customers,
  quotations = [],
  userRole,
  draftRestoredAt = null,
  lastAutoSavedAt = null,
  onDismissRestoredBanner,
  onUpdateDraft,
  onSaveQuotation,
  onClearQuotation,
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
  const [customerHistoryModalOpen, setCustomerHistoryModalOpen] = useState(false);
  const [customerHistorySearch, setCustomerHistorySearch] = useState('');
  const deferredCustomerHistorySearch = useDeferredValue(customerHistorySearch);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  const DEFAULT_PRESET_REMARKS = [
    'ส่งสินค้าภายใน 3 วันทำการ',
    'ราคารวมภาษีมูลค่าเพิ่ม 7% แล้ว',
    'สินค้าสั่งพิเศษ ไม่รับเปลี่ยนหรือคืน',
    'ยืนราคา 30 วัน นับจากวันที่ออกใบเสนอราคา',
    'ชำระเงินตามเงื่อนไขตกลง',
  ];

  const [presetRemarks, setPresetRemarks] = useState<string[]>(() => {
    if (typeof window === 'undefined') return DEFAULT_PRESET_REMARKS;
    try {
      const raw = window.localStorage.getItem('ssk_preset_document_remarks');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(String);
        }
      }
    } catch {}
    return DEFAULT_PRESET_REMARKS;
  });

  const persistPresetRemark = (noteText?: string) => {
    const trimmed = String(noteText ?? '').trim();
    if (!trimmed || trimmed === '-') return;
    setPresetRemarks((prev) => {
      if (prev.includes(trimmed)) return prev;
      const updated = [trimmed, ...prev].slice(0, 25);
      try {
        window.localStorage.setItem('ssk_preset_document_remarks', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const canUseSmartSearch = canUseSmartPriceSearch(userRole);

  const pastQuotationsForCustomer = useMemo(() => {
    if (!canUseSmartSearch) return [];
    if (!draft.customerId && !draft.customerName) return [];
    const id = draft.customerId.toLowerCase().trim();
    const name = draft.customerName.toLowerCase().trim();
    return (quotations || []).filter(
      (q) =>
        (id && q.customerId.toLowerCase().trim() === id) ||
        (name && q.customerName.toLowerCase().includes(name))
    );
  }, [canUseSmartSearch, quotations, draft.customerId, draft.customerName]);

  const filteredCustomerHistory = useMemo(
    () => filterCustomerPastQuotations(pastQuotationsForCustomer, deferredCustomerHistorySearch),
    [pastQuotationsForCustomer, deferredCustomerHistorySearch]
  );
  const isFilteringCustomerHistory = customerHistorySearch.trim().length > 0;

  useEffect(() => {
    if (!customerHistoryModalOpen) {
      setCustomerHistorySearch('');
    }
  }, [customerHistoryModalOpen]);

  const [priceHistoryTarget, setPriceHistoryTarget] = useState<{
    itemId: string;
    code: string;
    name: string;
    basePrice: number;
  } | null>(null);

  const pastItemHistoryMap = useMemo(() => {
    if (!canUseSmartSearch) {
      return new Map<string, CustomerItemPriceHistoryEntry[]>();
    }
    return findCustomerPriceHistoryByCode(
      quotations || [],
      draft.customerId,
      draft.customerName,
      {
        excludeQuoteNumber: isEditingMode ? draft.quoteNumber : undefined,
        maxEntriesPerItem: 5,
      }
    );
  }, [canUseSmartSearch, quotations, draft.customerId, draft.customerName, isEditingMode, draft.quoteNumber]);

  useEffect(() => {
    if (!canUseSmartSearch) {
      setCustomerHistoryModalOpen(false);
      setPriceHistoryTarget(null);
    }
  }, [canUseSmartSearch]);

  const [allPickerOpen, setAllPickerOpen] = useState(false);
  const [allPickerQuery, setAllPickerQuery] = useState('');
  const [pickerActiveIdx, setPickerActiveIdx] = useState(0);
  const [recentlyPickedIds, setRecentlyPickedIds] = useState<Record<string, boolean>>({});
  const pickTimerRef = useRef<Record<string, number>>({});
  const blurTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const pickTimers = pickTimerRef.current;
    return () => {
      Object.values(pickTimers).forEach((id) => window.clearTimeout(id));
      blurTimersRef.current.forEach((id) => window.clearTimeout(id));
      blurTimersRef.current = [];
    };
  }, []);

  const scheduleBlurAction = (fn: () => void) => {
    const id = window.setTimeout(fn, 180);
    blurTimersRef.current.push(id);
  };
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [a4PreviewOpen, setA4PreviewOpen] = useState(false);
  const allPickerDialogRef = useRef<HTMLDivElement | null>(null);
  const customDialogRef = useRef<HTMLDivElement | null>(null);
  const a4PreviewDialogRef = useRef<HTMLDivElement | null>(null);
  const customerHistoryDialogRef = useRef<HTMLDivElement | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productNoteAlerts, setProductNoteAlerts] = useState<
    Array<{
      id: string;
      productId: string;
      code: string;
      name: string;
      alert: ProductNoteAlert;
    }>
  >([]);
  const [pickerSelectionAlert, setPickerSelectionAlert] = useState<{
    code: string;
    name: string;
    alert: ProductNoteAlert;
  } | null>(null);

  useBackHandler(customerHistoryModalOpen, () => setCustomerHistoryModalOpen(false));
  useBackHandler(Boolean(priceHistoryTarget), () => setPriceHistoryTarget(null));
  useBackHandler(allPickerOpen, () => setAllPickerOpen(false));
  useBackHandler(customModalOpen, () => setCustomModalOpen(false));
  useBackHandler(a4PreviewOpen, () => setA4PreviewOpen(false));
  useBackHandler(exportModalOpen, () => setExportModalOpen(false));

  // Custom item form state
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cPkg, setCPkg] = useState('-');
  const [cUnit, setCUnit] = useState('ชิ้น');
  const [cQty, setCQty] = useState('1');
  const [cPrice, setCPrice] = useState('');
  const [cDiscount, setCDiscount] = useState('0%');
  const [cCash, setCCash] = useState('3%');
  const [cNote, setCNote] = useState('-');
  const [savingCustom, setSavingCustom] = useState(false);

  const exportRef = useRef<HTMLDivElement | null>(null);
  const autoAppliedCustomerRef = useRef<{ code: string; name: string } | null>(null);
  const custIdItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const custNameItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const quickAddItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pickerItemRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!draft.customerId.trim() && !draft.customerName.trim()) {
      autoAppliedCustomerRef.current = null;
    }
  }, [draft.customerId, draft.customerName]);

  // [PROMO_HINT_START]
  const [promoTracking, setPromoTracking] = useState<Record<string, PromoItemTracking>>({});
  const promoTrackingRef = useRef<Record<string, PromoItemTracking>>({});
  const [promoNotices, setPromoNotices] = useState<PromoNotice[]>([]);
  const [promoConfirm, setPromoConfirm] = useState<{
    open: boolean;
    itemId: string;
    itemName: string;
    mode: 'percent' | 'unitBaht';
    currentSummaryTh: string;
    currentSummaryEn: string;
    targetSummaryTh: string;
    targetSummaryEn: string;
    rule: PromoDiscountRule;
    baseTierRule?: PromoDiscountRule | null;
  } | null>(null);
  const promoCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const promoConfirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const [savePackConfirm, setSavePackConfirm] = useState<{
    open: boolean;
    mismatches: MandatoryPackMismatch[];
  } | null>(null);
  const savePackCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const savePackConfirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevPromoQuoteKeyRef = useRef<string>(`${isEditingMode ? 'edit' : 'new'}::${draft.quoteNumber}`);

  const commitPromoTracking = (next: Record<string, PromoItemTracking>) => {
    promoTrackingRef.current = next;
    setPromoTracking(next);
  };

  useBackHandler(Boolean(promoConfirm?.open), () => setPromoConfirm(null));
  useBackHandler(Boolean(savePackConfirm?.open), () => setSavePackConfirm(null));

  useEffect(() => {
    if (!promoConfirm?.open) return;
    promoCancelBtnRef.current?.focus();
    const handlePromoConfirmKey = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        setPromoConfirm(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement === promoCancelBtnRef.current) {
          promoConfirmBtnRef.current?.focus();
        } else {
          promoCancelBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handlePromoConfirmKey, true);
    return () => window.removeEventListener('keydown', handlePromoConfirmKey, true);
  }, [promoConfirm?.open]);

  useEffect(() => {
    if (!savePackConfirm?.open) return;
    savePackCancelBtnRef.current?.focus();
    const handleSavePackKey = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        setSavePackConfirm(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement === savePackCancelBtnRef.current) {
          savePackConfirmBtnRef.current?.focus();
        } else {
          savePackCancelBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleSavePackKey, true);
    return () => window.removeEventListener('keydown', handleSavePackKey, true);
  }, [savePackConfirm?.open]);

  // Reset promo tracking when switching to a different quotation or clearing all items
  useEffect(() => {
    const nextKey = `${isEditingMode ? 'edit' : 'new'}::${draft.quoteNumber}`;
    if (prevPromoQuoteKeyRef.current !== nextKey || draft.items.length === 0) {
      prevPromoQuoteKeyRef.current = nextKey;
      if (Object.keys(promoTrackingRef.current).length > 0) {
        promoTrackingRef.current = {};
        setPromoTracking({});
      }
      setPromoNotices((prev) => (prev.length > 0 ? [] : prev));
      setProductNoteAlerts((prev) => (prev.length > 0 ? [] : prev));
      setPickerSelectionAlert(null);
    }
  }, [isEditingMode, draft.quoteNumber, draft.items.length]);

  useEffect(() => {
    if (draft.items.length === 0) return;
    setProductNoteAlerts((prev) => {
      if (prev.length === 0) return prev;
      const activeProdIds = new Set(draft.items.map((it) => it.productId));
      const next = prev.filter((entry) => activeProdIds.has(entry.productId));
      return next.length === prev.length ? prev : next;
    });
  }, [draft.items]);

  // Reconcile promotion rules (auto-freebie rows, non-overlapping % discount, unitBaht price, notices, dedup on reopen)
  useEffect(() => {
    if (draft.items.length === 0) return;
    const prevTracking = promoTrackingRef.current;
    const result = reconcilePromoItems(draft.items, prevTracking, {
      catalogProducts: products,
    });
    const trackingChanged =
      JSON.stringify(prevTracking) !== JSON.stringify(result.tracking);

    if (trackingChanged) {
      promoTrackingRef.current = result.tracking;
      setPromoTracking(result.tracking);
    }
    if (result.notices.length > 0) {
      setPromoNotices((prev) => {
        const next = [...prev];
        for (const notice of result.notices) {
          const existingIdx = next.findIndex((n) => n.id === notice.id);
          if (existingIdx >= 0) next[existingIdx] = notice;
          else next.push(notice);
        }
        return next;
      });
    } else {
      // Auto-dismiss stale withdrawal notices once an item re-qualifies or is deleted
      setPromoNotices((prev) => {
        if (prev.length === 0) return prev;
        const aliveIds = new Set(draft.items.map((it) => it.id));
        const next = prev.filter((notice) => {
          const freeSuffix = '-free-removed';
          const discSuffix = '-disc-removed';
          const packSuffix = '-pack-adjusted';
          if (notice.id.endsWith(freeSuffix)) {
            const itemId = notice.id.slice(0, -freeSuffix.length);
            if (!aliveIds.has(itemId)) return false;
            const it = draft.items.find((x) => x.id === itemId);
            if (!it) return false;
            const ev = evaluatePromoForItem(it.note, it.pkg, it.unit, it.qty);
            if (ev?.free?.isQualified) return false;
          } else if (notice.id.endsWith(discSuffix)) {
            const itemId = notice.id.slice(0, -discSuffix.length);
            if (!aliveIds.has(itemId)) return false;
            const it = draft.items.find((x) => x.id === itemId);
            if (!it) return false;
            const tr = result.tracking[it.id];
            const isFreeDismissed =
              tr?.dismissedFreeAtQty !== undefined &&
              tr?.dismissedFreeAtQty !== null &&
              Math.abs(tr.dismissedFreeAtQty - it.qty) < 1e-9;
            const autoFreeId = buildPromoFreeRowId(it.id);
            const pairedFree =
              draft.items.find((f) => f.statusMode === 'free' && f.id === autoFreeId) ??
              draft.items.find((f) => f.statusMode === 'free' && doesFreeRowMatchMainItem(f, it));
            const ev = evaluatePromoForItem(it.note, it.pkg, it.unit, it.qty, {
              actualFreeQty: isFreeDismissed
                ? 0
                : pairedFree
                  ? Math.max(0, Number(pairedFree.qty) || 0)
                  : undefined,
              freeDismissed: isFreeDismissed,
            });
            if (ev?.discount?.isQualified) return false;
          } else if (notice.id.endsWith(packSuffix)) {
            const itemId = notice.id.slice(0, -packSuffix.length);
            if (!aliveIds.has(itemId)) return false;
          }
          return true;
        });
        return next.length === prev.length ? prev : next;
      });
    }
    if (result.changed) {
      onUpdateDraft((prev) =>
        prev.items === draft.items ? { ...prev, items: result.items } : prev
      );
    }
  }, [draft.items, promoTracking, products, onUpdateDraft]);

  const promoEvalMap = useMemo(() => {
    const map = new Map<string, PromoEvaluation>();
    const claimedFreeIds = new Set<string>();
    const freeById = new Map<string, QuotationItem>();
    for (const it of draft.items) {
      if (it.statusMode === 'free') freeById.set(it.id, it);
    }
    for (const it of draft.items) {
      if (it.statusMode !== 'normal') continue;
      const autoFreeId = buildPromoFreeRowId(it.id);
      if (freeById.has(autoFreeId)) claimedFreeIds.add(autoFreeId);
    }
    for (const it of draft.items) {
      if (it.statusMode !== 'normal') continue;
      const tr = promoTracking[it.id];
      const freeDismissed =
        tr?.dismissedFreeAtQty !== undefined &&
        tr?.dismissedFreeAtQty !== null &&
        Math.abs(tr.dismissedFreeAtQty - it.qty) < 1e-9;

      let pairedFree: QuotationItem | undefined = freeById.get(buildPromoFreeRowId(it.id));
      if (!pairedFree) {
        for (const candidate of draft.items) {
          if (claimedFreeIds.has(candidate.id)) continue;
          if (doesFreeRowMatchMainItem(candidate, it)) {
            pairedFree = candidate;
            claimedFreeIds.add(candidate.id);
            break;
          }
        }
      }

      const ev = evaluatePromoForItem(it.note, it.pkg, it.unit, it.qty, {
        actualFreeQty: freeDismissed
          ? 0
          : pairedFree
            ? Math.max(0, Number(pairedFree.qty) || 0)
            : undefined,
        freeDismissed,
      });
      if (ev) map.set(it.id, ev);
    }
    return map;
  }, [draft.items, promoTracking]);

  const packRuleMap = useMemo(() => {
    const map = new Map<string, MandatoryPackRule>();
    for (const it of draft.items) {
      if (it.statusMode !== 'normal') continue;
      const pr = parseMandatoryPackRule(it.note, it.pkg, it.unit);
      if (pr) map.set(it.id, pr);
    }
    return map;
  }, [draft.items]);

  const handleCommitQty = (item: QuotationItem, rawQty: number): number => {
    const packRule = item.statusMode === 'normal' ? packRuleMap.get(item.id) : undefined;
    if (packRule?.status === 'enforced' && packRule.packSize !== null) {
      const snapped = snapQtyToPack(rawQty, packRule.packSize);
      if (snapped.adjusted) {
        const msg = buildPackAdjustmentNotice(item.name, packRule, rawQty, snapped.nextQty);
        const noticeId = `${item.id}-pack-adjusted`;
        setPromoNotices((prev) => [
          ...prev.filter((n) => n.id !== noticeId),
          {
            id: noticeId,
            kind: 'pack_adjusted',
            messageTh: msg.th,
            messageEn: msg.en,
          },
        ]);
      }
      updateItem(item.id, { qty: snapped.nextQty });
      return snapped.nextQty;
    }
    updateItem(item.id, { qty: rawQty });
    return rawQty;
  };

  const handleStepPackQty = (item: QuotationItem, delta: -1 | 1) => {
    const packRule = item.statusMode === 'normal' ? packRuleMap.get(item.id) : undefined;
    if (!packRule || packRule.status !== 'enforced' || packRule.packSize === null) return;
    const nextQty = stepQtyByPack(item.qty, packRule.packSize, delta);
    const noticeId = `${item.id}-pack-adjusted`;
    setPromoNotices((prev) => prev.filter((n) => n.id !== noticeId));
    updateItem(item.id, { qty: nextQty });
  };

  const handleCancelPromoDiscount = (item: QuotationItem) => {
    const prevT = promoTrackingRef.current[item.id] ?? {};
    const nextT: PromoItemTracking = {
      ...prevT,
      appliedMode: null,
      appliedDiscountPct: null,
      appliedCustomDiscount: null,
      appliedUnitPrice: null,
      appliedDiscountLabel: null,
      appliedPromoBadgeTh: null,
      appliedPromoBadgeEn: null,
      originalCustomDiscount: null,
      originalItemDiscVal: null,
      originalPrice: null,
      dismissedDiscountAtQty: item.qty,
    };
    commitPromoTracking({
      ...promoTrackingRef.current,
      [item.id]: nextT,
    });
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== item.id) return it;
        if (prevT.appliedMode === 'unitPrice') {
          return {
            ...it,
            customPrice:
              prevT.originalPrice !== undefined && prevT.originalPrice !== null
                ? prevT.originalPrice
                : it.basePrice,
          };
        }
        return {
          ...it,
          customDiscount: prevT.originalCustomDiscount ?? it.customDiscount,
          itemDiscVal: prevT.originalItemDiscVal ?? 0,
        };
      }),
    }));
  };

  const applyPromoDiscountNow = (
    item: QuotationItem,
    rule: PromoDiscountRule,
    baseTierRule?: PromoDiscountRule | null
  ) => {
    const prevT = promoTrackingRef.current[item.id] ?? {};

    if (rule.discountType === 'unitBaht') {
      const origPrice = Math.round(
        Math.max(0, Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice) * 100
      ) / 100;
      const newPrice = Math.max(0, Math.round((origPrice - rule.amountPerUnit) * 100) / 100);
      const badge = buildUnitBahtBadge(rule, origPrice);
      commitPromoTracking({
        ...promoTrackingRef.current,
        [item.id]: {
          ...prevT,
          appliedMode: 'unitPrice',
          originalPrice: origPrice,
          appliedUnitPrice: newPrice,
          appliedDiscountPct: null,
          appliedCustomDiscount: null,
          originalCustomDiscount: null,
          originalItemDiscVal: null,
          appliedDiscountLabel: rule.label,
          appliedPromoBadgeTh: badge.th,
          appliedPromoBadgeEn: badge.en,
          manualPriceTouched: false,
          dismissedDiscountAtQty: null,
        },
      });
      onUpdateDraft((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === item.id ? { ...it, customPrice: newPrice } : it
        ),
      }));
      return;
    }

    const strategy = resolveTieredPercentStrategy(item.customDiscount, rule, baseTierRule);
    if (strategy.action !== 'extra' && strategy.action !== 'replace') return;

    commitPromoTracking({
      ...promoTrackingRef.current,
      [item.id]: {
        ...prevT,
        appliedMode: strategy.action === 'replace' ? 'replace' : 'extra',
        originalCustomDiscount: item.customDiscount,
        originalItemDiscVal: Number(item.itemDiscVal) || 0,
        originalPrice: null,
        appliedUnitPrice: null,
        appliedCustomDiscount: strategy.targetCustomDiscount,
        appliedDiscountPct: strategy.targetItemDiscVal,
        appliedDiscountLabel: strategy.badgeTh,
        appliedPromoBadgeTh: strategy.badgeTh,
        appliedPromoBadgeEn: strategy.badgeEn,
        dismissedDiscountAtQty: null,
      },
    });
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === item.id
          ? {
              ...it,
              customDiscount: strategy.targetCustomDiscount,
              itemDiscVal: strategy.targetItemDiscVal,
            }
          : it
      ),
    }));
  };

  const handleApplyPromoDiscount = (
    item: QuotationItem,
    rule: PromoDiscountRule,
    baseTierRule?: PromoDiscountRule | null
  ) => {
    const prevT = promoTrackingRef.current[item.id];
    if (rule.discountType === 'unitBaht') {
      const curPrice = Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice;
      const isOwned = prevT?.appliedMode === 'unitPrice';
      const hasManualPrice =
        !isOwned && (prevT?.manualPriceTouched || Math.abs(curPrice - item.basePrice) > 0.005);

      if (hasManualPrice) {
        const nextPrice = Math.max(0, Math.round((curPrice - rule.amountPerUnit) * 100) / 100);
        setPromoConfirm({
          open: true,
          itemId: item.id,
          itemName: item.name,
          mode: 'unitBaht',
          currentSummaryTh: `ราคา ${formatPromoPrice2(curPrice)} บาท`,
          currentSummaryEn: `price ${formatPromoPrice2(curPrice)} THB`,
          targetSummaryTh: `${formatPromoPrice2(nextPrice)} บาท (${rule.label})`,
          targetSummaryEn: `${formatPromoPrice2(nextPrice)} THB (${rule.label})`,
          rule,
        });
        return;
      }
      applyPromoDiscountNow(item, rule, baseTierRule);
      return;
    }

    const currentExtra = Number(item.itemDiscVal) || 0;
    const isPromoOwned =
      prevT?.appliedMode === 'extra' || prevT?.appliedMode === 'replace';

    if (currentExtra > 0 && !isPromoOwned) {
      setPromoConfirm({
        open: true,
        itemId: item.id,
        itemName: item.name,
        mode: 'percent',
        currentSummaryTh: `ลดพิเศษ ${currentExtra}% ที่กรอกเอง`,
        currentSummaryEn: `manual ${currentExtra}% extra discount`,
        targetSummaryTh: `"${rule.label}"`,
        targetSummaryEn: `"${rule.label}"`,
        rule,
        baseTierRule,
      });
      return;
    }
    applyPromoDiscountNow(item, rule, baseTierRule);
  };

  const renderPromoBadgeAndControls = (
    item: QuotationItem,
    isMobile: boolean
  ): React.ReactNode => {
    const packRule = item.statusMode === 'normal' ? packRuleMap.get(item.id) : undefined;
    const isPackMismatch =
      packRule?.status === 'enforced' &&
      packRule.packSize !== null &&
      !isQtyMultipleOfPack(item.qty, packRule.packSize);
    const isPackWarning = packRule?.status === 'warning';
    const suggestedPackQty =
      isPackMismatch && packRule?.packSize !== null
        ? snapQtyToPack(item.qty, packRule.packSize).nextQty
        : null;

    const btnSizeCls = isMobile
      ? 'min-h-[44px] px-3 py-1.5 text-xs'
      : 'px-2.5 py-1 text-[11px]';

    const packAlertBar =
      isPackWarning && packRule?.warningTh ? (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.16] border-[#FF9500]/30 dark:border-[#FF9F0A]/35 text-[#9A4E00] dark:text-[#FFD60A]">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium break-words">
              {t(packRule.warningTh, packRule.warningEn || packRule.warningTh)}
            </span>
          </div>
        </div>
      ) : isPackMismatch && packRule && suggestedPackQty !== null ? (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 bg-[#FF9500]/[0.10] dark:bg-[#FF9F0A]/[0.16] border-[#FF9500]/30 dark:border-[#FF9F0A]/35 text-[#9A4E00] dark:text-[#FFD60A]">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium break-words">
              {t(
                `จำนวน ${formatPromoNumCompact(item.qty)} ไม่เต็มแพ็ก (${packRule.badgeTh}) — กรุณาตรวจสอบก่อนบันทึก`,
                `Qty ${formatPromoNumCompact(item.qty)} is not a multiple of ${packRule.badgeEn}`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleCommitQty(item, suggestedPackQty)}
            className={`${btnSizeCls} rounded-md font-semibold bg-[#FF9500] hover:bg-[#E08600] dark:bg-[#FF9F0A] dark:text-[#1D1D1F] text-white transition-colors whitespace-nowrap cursor-pointer`}
          >
            {t(
              `ปรับเป็น ${formatPromoNumCompact(suggestedPackQty)}`,
              `Set ${formatPromoNumCompact(suggestedPackQty)}`
            )}
          </button>
        </div>
      ) : null;

    const noteAlert =
      item.statusMode === 'normal' ? detectProductNoteAlert(item.note) : null;
    const noteAlertBar = noteAlert ? (
      <div
        role="alert"
        className="print:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 bg-[#FF9500]/[0.12] dark:bg-[#FF9F0A]/[0.18] border-[#FF9500]/35 dark:border-[#FF9F0A]/40 text-[#9A4E00] dark:text-[#FFD60A]"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#D97706] dark:text-[#FF9F0A]" />
          <span className="font-semibold break-words">
            {t(noteAlert.messageTh, noteAlert.messageEn)}
          </span>
        </div>
      </div>
    ) : null;

    const combineWithNoteAlert = (node: React.ReactNode): React.ReactNode => {
      if (!noteAlertBar) return node;
      if (!node) return noteAlertBar;
      return (
        <div className="print:hidden space-y-1.5">
          {noteAlertBar}
          {node}
        </div>
      );
    };

    const ev = promoEvalMap.get(item.id);
    if (!ev) {
      return combineWithNoteAlert(packAlertBar);
    }
    const track = promoTracking[item.id];
    const discEval = ev.discount ?? null;
    const discRule = discEval?.rule ?? null;
    const currentExtra = Number(item.itemDiscVal) || 0;
    const curPrice = Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice;

    const isAutoUnitPriceActive =
      Boolean(discRule?.discountType === 'unitBaht') &&
      track?.appliedMode === 'unitPrice' &&
      track?.appliedUnitPrice !== undefined &&
      track?.appliedUnitPrice !== null &&
      Math.abs(curPrice - track.appliedUnitPrice) < 0.005;

    const isAutoPercentActive =
      Boolean(discRule?.discountType === 'percent') &&
      (track?.appliedMode === 'extra' || track?.appliedMode === 'replace');

    const isAutoDiscountActive = isAutoUnitPriceActive || isAutoPercentActive;

    const percentStrategy =
      discRule && discRule.discountType === 'percent' && !isAutoPercentActive
        ? resolveTieredPercentStrategy(item.customDiscount, discRule, discEval?.baseTierRule)
        : null;

    const isEqualPercentNote = percentStrategy?.action === 'equal';
    const isBaseAmountNote = percentStrategy?.action === 'textOnly';

    const isManualUnitPriceBlocking =
      Boolean(discEval?.isQualified) &&
      discRule?.discountType === 'unitBaht' &&
      !isAutoUnitPriceActive &&
      Boolean(track?.manualPriceTouched || Math.abs(curPrice - item.basePrice) > 0.005);

    const isManualPercentBlocking =
      Boolean(discEval?.isQualified) &&
      discRule?.discountType === 'percent' &&
      !isAutoPercentActive &&
      !isEqualPercentNote &&
      !isBaseAmountNote &&
      currentExtra > 0;

    const isManualBlocking = isManualUnitPriceBlocking || isManualPercentBlocking;

    const isDismissedDiscCanApply =
      Boolean(discEval?.isQualified) &&
      !isAutoDiscountActive &&
      !isManualBlocking &&
      !isEqualPercentNote &&
      !isBaseAmountNote &&
      track?.dismissedDiscountAtQty !== undefined &&
      track?.dismissedDiscountAtQty !== null;

    const matchedFreeRow = draft.items.find(
      (x) =>
        x.statusMode === 'free' &&
        (x.id === buildPromoFreeRowId(item.id) || doesFreeRowMatchMainItem(x, item))
    );
    const activeFreeQty = matchedFreeRow
      ? Math.max(0, Number(matchedFreeRow.qty) || 0)
      : 0;
    const showNearFree = Boolean(ev.free?.isNearNext);
    const showActiveFree = Boolean(ev.free?.isQualified && matchedFreeRow && activeFreeQty > 0);
    const showNearDisc = Boolean(discEval?.isNear);
    const showNearNextTier = Boolean(discEval?.isNearNextTier && discEval?.nextRule);
    const showTextOnly =
      ev.parsed.kind === 'textOnly' ||
      Boolean(ev.parsed.extraTextNote) ||
      isEqualPercentNote ||
      isBaseAmountNote;

    if (
      !showNearFree &&
      !showActiveFree &&
      !showNearDisc &&
      !showNearNextTier &&
      !isAutoDiscountActive &&
      !isManualBlocking &&
      !isDismissedDiscCanApply &&
      !showTextOnly
    ) {
      return combineWithNoteAlert(packAlertBar);
    }

    const unitProj =
      discRule?.discountType === 'unitBaht' && (showNearDisc || isAutoUnitPriceActive)
        ? computeUnitBahtProjection(item, discRule, track?.originalPrice)
        : null;

    const toneCls =
      isAutoDiscountActive || showActiveFree
        ? 'bg-[#34C759]/[0.08] dark:bg-[#30D158]/[0.14] border-[#34C759]/25 dark:border-[#30D158]/30 text-[#1D5E2E] dark:text-[#A9F0BA]'
        : showNearFree || showNearDisc || showNearNextTier
          ? 'bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/[0.14] border-[#007AFF]/20 dark:border-[#0A84FF]/30 text-[#00408A] dark:text-[#9FD0FF]'
          : 'bg-[#F2F2F7]/80 dark:bg-[#2C2C2E]/80 border-[var(--macos-hairline)] text-[var(--macos-text-secondary)]';

    const applyBtnLabelTh =
      discRule?.discountType === 'unitBaht'
        ? `ใช้โปรลด ${formatPromoNumCompact(discRule.amountPerUnit)} บาท`
        : discRule?.isFollowExtra
          ? `ใช้โปร (${discRule.label})`
          : `ใช้โปรลด ${discRule?.discountPercent ?? 0}%`;
    const applyBtnLabelEn =
      discRule?.discountType === 'unitBaht'
        ? `Apply -${formatPromoNumCompact(discRule.amountPerUnit)} THB`
        : `Apply ${discRule?.discountPercent ?? 0}%`;

    const hasCombinedQualifiedSummary = Boolean(
      showActiveFree &&
        ev.free &&
        isAutoDiscountActive &&
        discRule &&
        discEval &&
        discEval.freeQtyCounted > 0
    );
    const hasCombinedNearSummary = Boolean(
      showActiveFree &&
        ev.free &&
        showNearDisc &&
        discEval &&
        discEval.freeQtyCounted > 0
    );
    const mergeNearFreeIntoDisc = Boolean(
      showNearFree &&
        ev.free &&
        showNearDisc &&
        discEval &&
        Math.abs(ev.free.shortQty - discEval.shortQty) < 1e-6
    );
    const buildCombinedTargetPrefixTh = (rule: PromoDiscountRule, billed: number, free: number, total: number) => {
      const expr = `(${formatPromoNumCompact(billed)} + ${formatPromoNumCompact(free)} = ${formatPromoNumCompact(total)})`;
      if (rule.sourceKind === 'carton') return `ครบยกลัง ${expr}`;
      if (rule.sourceKind === 'pack') {
        const packPrefix = rule.label.replace(/(?:ลด|ตาม).*$/, '').trim();
        return `ครบ${packPrefix || 'แพ็ก'} ${expr}`;
      }
      return `ครบเป้า ${expr}`;
    };

    const promoCard = (
      <div
        className={`print:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 ${toneCls}`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          {ev.free && !discRule ? (
            <Gift className="w-3.5 h-3.5 shrink-0 opacity-85" />
          ) : (
            <Tag className="w-3.5 h-3.5 shrink-0 opacity-85" />
          )}

          {hasCombinedQualifiedSummary && discRule && discEval && (
            <span className="font-semibold">
              {t(
                `แถม ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''} · ${buildCombinedTargetPrefixTh(
                  discRule,
                  item.qty,
                  discEval.freeQtyCounted,
                  discEval.countedQty
                )} ${track?.appliedPromoBadgeTh || discRule.label}`,
                `Free ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''} · Reached target (${formatPromoNumCompact(item.qty)} + ${formatPromoNumCompact(discEval.freeQtyCounted)} = ${formatPromoNumCompact(discEval.countedQty)}) ${track?.appliedPromoBadgeEn || discRule.label}`
              )}
            </span>
          )}

          {!hasCombinedQualifiedSummary && hasCombinedNearSummary && discEval && (
            <span className="font-semibold">
              {t(
                `แถม ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''} (รวม ${formatPromoNumCompact(item.qty)} + ${formatPromoNumCompact(discEval.freeQtyCounted)} = ${formatPromoNumCompact(discEval.countedQty)})`,
                `Free ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''} (total ${formatPromoNumCompact(item.qty)} + ${formatPromoNumCompact(discEval.freeQtyCounted)} = ${formatPromoNumCompact(discEval.countedQty)})`
              )}
            </span>
          )}

          {!hasCombinedQualifiedSummary &&
            !hasCombinedNearSummary &&
            showActiveFree &&
            ev.free && (
              <span className="font-semibold">
                {t(
                  `แถมอัตโนมัติ ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''}`,
                  `Auto-free ${formatPromoNumCompact(activeFreeQty)} ${item.unit || ''}`
                )}
                <span className="font-normal opacity-80"> ({ev.free.rule.label})</span>
              </span>
            )}

          {!hasCombinedQualifiedSummary && isAutoDiscountActive && discRule && (
            <span className="font-semibold">
              {showActiveFree ? '· ' : ''}
              {t(
                `ใช้โปร: ${track?.appliedPromoBadgeTh || discRule.label}`,
                `Applied promo: ${track?.appliedPromoBadgeEn || discRule.label}`
              )}
            </span>
          )}

          {showNearFree && !mergeNearFreeIntoDisc && ev.free && (
            <span>
              {showActiveFree || isAutoDiscountActive ? '· ' : ''}
              {ev.free.earnedFreeQty > 0
                ? t(
                    `ขาดอีก ${ev.free.shortQty} ${item.unit || ''} เพื่อรับเพิ่มแถม ${ev.free.nextFreeQty} (รวมแถม ${ev.free.totalIfToppedUp})`,
                    `Add ${ev.free.shortQty} more ${item.unit || ''} for +${ev.free.nextFreeQty} free (total ${ev.free.totalIfToppedUp})`
                  )
                : t(
                    `ขาดอีก ${ev.free.shortQty} ${item.unit || ''} เพื่อรับแถม ${ev.free.nextFreeQty}`,
                    `Add ${ev.free.shortQty} more ${item.unit || ''} for ${ev.free.nextFreeQty} free`
                  )}
            </span>
          )}

          {showNearDisc && discEval && (
            <span>
              {showActiveFree || (showNearFree && !mergeNearFreeIntoDisc) ? '· ' : ''}
              {discRule?.discountType === 'unitBaht' && unitProj
                ? t(
                    `ขาดอีก ${discEval.shortQty} ${item.unit || ''} เพื่อรับ ${discRule.label} · ราคาใหม่ ${formatPromoPrice2(unitProj.newPrice)} (ยอด ${discRule.targetQty} ${item.unit || ''}: ${formatPromoPrice2(unitProj.beforeTotalAtTarget)} → ${formatPromoPrice2(unitProj.afterTotalAtTarget)})`,
                    `Add ${discEval.shortQty} more ${item.unit || ''} for ${discRule.label} · New price ${formatPromoPrice2(unitProj.newPrice)} (${discRule.targetQty} ${item.unit || ''}: ${formatPromoPrice2(unitProj.beforeTotalAtTarget)} → ${formatPromoPrice2(unitProj.afterTotalAtTarget)})`
                  )
                : mergeNearFreeIntoDisc && ev.free
                  ? t(
                      `ขาดอีก ${discEval.shortQty} ${item.unit || ''} เพื่อรับ ${discEval.rule.label} และแถมเพิ่ม ${ev.free.nextFreeQty} (รวมแถม ${ev.free.totalIfToppedUp})`,
                      `Add ${discEval.shortQty} more ${item.unit || ''} for ${discEval.rule.label} and +${ev.free.nextFreeQty} free (total ${ev.free.totalIfToppedUp})`
                    )
                  : t(
                      `ขาดอีก ${discEval.shortQty} ${item.unit || ''} เพื่อรับ ${discEval.rule.label}`,
                      `Add ${discEval.shortQty} more ${item.unit || ''} for ${discEval.rule.label}`
                    )}
            </span>
          )}

          {showNearNextTier && discEval?.nextRule && (
            <span>
              {isAutoDiscountActive || showActiveFree ? '· ' : ''}
              {t(
                `ขาดอีก ${discEval.nextShortQty} ${item.unit || ''} เพื่อรับ ${discEval.nextRule.label}`,
                `Add ${discEval.nextShortQty} more ${item.unit || ''} for ${discEval.nextRule.label}`
              )}
            </span>
          )}

          {isManualUnitPriceBlocking && discRule && (
            <span>
              {t(
                `เข้าเงื่อนไข ${discRule.label} (คงราคาที่กรอกเอง ${formatPromoPrice2(curPrice)})`,
                `Qualified for ${discRule.label} (manual price ${formatPromoPrice2(curPrice)} kept)`
              )}
            </span>
          )}

          {isManualPercentBlocking && discRule && (
            <span>
              {t(
                `เข้าเงื่อนไข ${discRule.label} (มีลดพิเศษที่กรอกเอง ${currentExtra}%)`,
                `Qualified for ${discRule.label} (manual ${currentExtra}% kept)`
              )}
            </span>
          )}

          {isDismissedDiscCanApply && discRule && (
            <span>
              {t(
                `เข้าเงื่อนไข ${discRule.label} (ยกเลิกไว้ที่จำนวนนี้)`,
                `Qualified for ${discRule.label} (dismissed at this qty)`
              )}
            </span>
          )}

          {isEqualPercentNote && percentStrategy?.action === 'equal' && (
            <span className="text-[var(--macos-text-secondary)]">
              {t(percentStrategy.messageTh, percentStrategy.messageEn)}
            </span>
          )}

          {isBaseAmountNote && discRule && (
            <span className="text-[var(--macos-text-secondary)]">
              {t(
                `หมายเหตุโปร: ${ev.parsed.rawNote} (ส่วนลดเดิม "${item.customDiscount}" เป็นจำนวนเงิน — ไม่คำนวณอัตโนมัติ)`,
                `Promo note: ${ev.parsed.rawNote} (Baht discount "${item.customDiscount}" — text only)`
              )}
            </span>
          )}

          {ev.parsed.kind === 'textOnly' && (
            <span className="text-[var(--macos-text-secondary)]">
              {t(`หมายเหตุโปร: ${ev.parsed.rawNote}`, `Promo note: ${ev.parsed.rawNote}`)}
            </span>
          )}

          {ev.parsed.kind !== 'textOnly' && ev.parsed.extraTextNote && (
            <span className="opacity-80">
              · {t(`เพิ่มเติม: ${ev.parsed.extraTextNote}`, `Note: ${ev.parsed.extraTextNote}`)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {isAutoDiscountActive && (
            <button
              type="button"
              onClick={() => handleCancelPromoDiscount(item)}
              className={`${btnSizeCls} rounded-md font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#D70015] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.08] transition-colors whitespace-nowrap cursor-pointer`}
            >
              {t('ยกเลิกโปร', 'Cancel promo')}
            </button>
          )}

          {(isManualBlocking || isDismissedDiscCanApply) && discRule && (
            <button
              type="button"
              onClick={() => handleApplyPromoDiscount(item, discRule, discEval?.baseTierRule)}
              className={`${btnSizeCls} rounded-md font-semibold bg-[#007AFF] hover:bg-[#0066D6] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white transition-colors whitespace-nowrap cursor-pointer`}
            >
              {t(applyBtnLabelTh, applyBtnLabelEn)}
            </button>
          )}
        </div>
      </div>
    );

    if (!packAlertBar) return combineWithNoteAlert(promoCard);
    return combineWithNoteAlert(
      <div className="print:hidden space-y-1.5">
        {packAlertBar}
        {promoCard}
      </div>
    );
  };
  // [PROMO_HINT_END]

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

  const totals = useMemo(
    () => calculateQuotationTotals(draft.items, draft.includeVat),
    [draft.items, draft.includeVat]
  );

  const expiryLabel = useMemo(
    () => computeExpiryDateLabel(draft.date, draft.validDays, lang),
    [draft.date, draft.validDays, lang]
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
    const filtered = findProductMatchesWithLimit(products, kw, 60);
    return rankSmartProductMatches(filtered, pastItemHistoryMap, kw).slice(0, 50);
  }, [products, deferredProductQuery, pastItemHistoryMap]);

  const pickerMatches = useMemo(() => {
    const kw = deferredPickerQuery.toLowerCase().trim();
    if (!kw) return products.slice(0, 100);
    const filtered = findProductMatchesWithLimit(products, kw, 120);
    return rankSmartProductMatches(filtered, pastItemHistoryMap, kw).slice(0, 100);
  }, [products, deferredPickerQuery, pastItemHistoryMap]);

  useEffect(() => {
    if (!allPickerOpen && !customModalOpen && !a4PreviewOpen && !customerHistoryModalOpen && !exportModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      const topTarget = customModalOpen
        ? customDialogRef.current
        : allPickerOpen
          ? allPickerDialogRef.current
          : customerHistoryModalOpen
            ? customerHistoryDialogRef.current
            : a4PreviewDialogRef.current;
      if (topTarget && !isTopmostDialog(topTarget)) return;

      if (shouldHandleEscapeKey(e)) {
        if (exportModalOpen) return;
        e.preventDefault();
        e.stopPropagation();
        if (customModalOpen) setCustomModalOpen(false);
        else if (allPickerOpen) setAllPickerOpen(false);
        else if (customerHistoryModalOpen) setCustomerHistoryModalOpen(false);
        else if (a4PreviewOpen) setA4PreviewOpen(false);
        return;
      }

      if (allPickerOpen && !customModalOpen && !a4PreviewOpen && !customerHistoryModalOpen && !exportModalOpen) {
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
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [allPickerOpen, customModalOpen, a4PreviewOpen, customerHistoryModalOpen, exportModalOpen, pickerMatches, pickerActiveIdx]);

  const hasPositiveCashRate = (cashPercent: string) =>
    (parseFloat(normalizeCashPercentColumn(cashPercent).replace('%', '')) || 0) > 0;

  const selectCustomer = (c: Customer) => {
    const normalizedTerm = normalizePaymentTermValue(c.paymentTerm);
    const cashEligible = isCashEligibleTerm(normalizedTerm);
    autoAppliedCustomerRef.current = {
      code: String(c.code || '').trim().toLowerCase(),
      name: String(c.name || '').trim().toLowerCase(),
    };
    onUpdateDraft((prev) => ({
      ...prev,
      customerId: c.code,
      customerName: c.name,
      customerBranch: c.branch || '',
      customerAddress: c.address,
      customerTaxId: c.taxId || '',
      customerContact: c.phone,
      customerShipping: c.shipping,
      paymentTerm: normalizedTerm,
      items: prev.items.map((it) =>
        it.statusMode === 'normal'
          ? { ...it, includeCash: cashEligible && hasPositiveCashRate(it.cashPercent) }
          : it
      ),
    }));
    setCustIdSuggestionsOpen(false);
    setCustIdActiveIdx(-1);
    setCustNameSuggestionsOpen(false);
    setCustNameActiveIdx(-1);
  };

  const handlePaymentTermChange = (val: string) => {
    const normalized = normalizePaymentTermValue(val);
    const cashEligible = isCashEligibleTerm(normalized);
    onUpdateDraft((prev) => ({
      ...prev,
      paymentTerm: normalized,
      items: prev.items.map((it) => ({
        ...it,
        includeCash:
          it.statusMode === 'normal'
            ? cashEligible && hasPositiveCashRate(it.cashPercent)
            : false,
      })),
    }));
  };

  useEffect(() => {
    return () => {
      Object.values(pickTimerRef.current).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const pushProductNoteAlertBanner = (params: {
    productId: string;
    code: string;
    name: string;
    note?: string;
  }) => {
    const alert = detectProductNoteAlert(params.note);
    if (!alert) return;
    setProductNoteAlerts((prev) => {
      const filtered = prev.filter((a) => a.productId !== params.productId);
      return [
        {
          id: `note-alert-${params.productId}`,
          productId: params.productId,
          code: params.code,
          name: params.name,
          alert,
        },
        ...filtered,
      ];
    });
  };

  const handleAddProduct = (p: Product, options?: { fromCatalogModal?: boolean }) => {
    // [PROMO_HINT_START]
    const initialQty = getInitialPromoPackQty(p.note, p.pkg, p.unit);
    // [PROMO_HINT_END]
    const newItem = createQuotationItemFromProduct(p, draft.paymentTerm, initialQty);
    onUpdateDraft((prev) => ({
      ...prev,
      items: [...prev.items, { ...newItem, cashPercent: newItem.cashPercent }],
    }));

    const noteAlert = detectProductNoteAlert(p.note);
    if (noteAlert) {
      pushProductNoteAlertBanner({
        productId: p.id,
        code: p.code,
        name: p.name,
        note: p.note,
      });
    }

    if (options?.fromCatalogModal) {
      if (noteAlert) {
        setPickerSelectionAlert({
          code: p.code,
          name: p.name,
          alert: noteAlert,
        });
      }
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

  const updateItem = (id: string, patch: Partial<QuotationItem>) => {
    // [PROMO_HINT_START]
    const editingPrice = 'customPrice' in patch;
    const editingDisc = 'itemDiscVal' in patch || 'customDiscount' in patch;
    if (editingPrice || editingDisc) {
      const targetItem = draft.items.find((it) => it.id === id);
      const prevT = promoTrackingRef.current[id] ?? {};
      const nextT: PromoItemTracking = { ...prevT };
      if (editingPrice) {
        nextT.manualPriceTouched = true;
        if (prevT.appliedMode === 'unitPrice') {
          nextT.appliedMode = null;
          nextT.appliedUnitPrice = null;
          nextT.appliedDiscountLabel = null;
          nextT.appliedPromoBadgeTh = null;
          nextT.appliedPromoBadgeEn = null;
          nextT.originalPrice = null;
          nextT.dismissedDiscountAtQty = targetItem ? targetItem.qty : prevT.dismissedDiscountAtQty;
        }
      }
      if (editingDisc && (prevT.appliedMode === 'extra' || prevT.appliedMode === 'replace' || 'itemDiscVal' in patch)) {
        if (prevT.appliedMode !== 'unitPrice') {
          nextT.appliedMode = null;
          nextT.appliedCustomDiscount = null;
          nextT.appliedDiscountPct = null;
          nextT.appliedDiscountLabel = null;
          nextT.appliedPromoBadgeTh = null;
          nextT.appliedPromoBadgeEn = null;
          nextT.originalCustomDiscount = null;
          nextT.originalItemDiscVal = null;
          nextT.dismissedDiscountAtQty = targetItem ? targetItem.qty : prevT.dismissedDiscountAtQty;
        }
      }
      promoTrackingRef.current = {
        ...promoTrackingRef.current,
        [id]: nextT,
      };
      setPromoTracking(promoTrackingRef.current);
    }
    // [PROMO_HINT_END]
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const toggleItemStatus = (item: QuotationItem) => {
    const cashEligible = isCashEligibleTerm(draft.paymentTerm);
    if (item.statusMode === 'normal') {
      updateItem(item.id, { statusMode: 'free', includeCash: false });
    } else if (item.statusMode === 'free') {
      updateItem(item.id, { statusMode: 'dash', includeCash: false });
    } else {
      updateItem(item.id, {
        statusMode: 'normal',
        includeCash: cashEligible && hasPositiveCashRate(item.cashPercent),
      });
    }
  };

  const removeItem = (id: string) => {
    const snap = removeItemWithSnapshot(draft.items, (it) => it.id === id);
    if (!snap.removed) return;
    const removedItem = snap.removed;
    const removedIdx = snap.removedIndex;
    // [PROMO_HINT_START]
    const removedAutoFreeParentId =
      getPromoFreeParentId(removedItem.id) ??
      (removedItem.statusMode === 'free'
        ? draft.items.find(
            (it) => it.statusMode === 'normal' && doesFreeRowMatchMainItem(removedItem, it)
          )?.id ?? null
        : null);
    if (removedAutoFreeParentId) {
      const parentItem = draft.items.find((it) => it.id === removedAutoFreeParentId);
      if (parentItem) {
        const prevT = promoTrackingRef.current[removedAutoFreeParentId] ?? {};
        commitPromoTracking({
          ...promoTrackingRef.current,
          [removedAutoFreeParentId]: {
            ...prevT,
            dismissedFreeAtQty: parentItem.qty,
          },
        });
      }
    }
    // [PROMO_HINT_END]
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
        // [PROMO_HINT_START]
        if (removedAutoFreeParentId) {
          const prevT = promoTrackingRef.current[removedAutoFreeParentId] ?? {};
          commitPromoTracking({
            ...promoTrackingRef.current,
            [removedAutoFreeParentId]: {
              ...prevT,
              dismissedFreeAtQty: null,
            },
          });
        }
        // [PROMO_HINT_END]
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
    while (c >= 0 && c <= 8) {
      const el = document.querySelector<HTMLElement>(
        `[data-qt-row="${targetRow}"][data-qt-col="${c}"]`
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

  const executeSaveQuotation = async () => {
    persistPresetRemark(draft.note);
    setSaving(true);
    try {
      await onSaveQuotation();
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!draft.customerName.trim()) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาระบุชื่อลูกค้าก่อนบันทึก', 'Please enter a customer name before saving'), 'warning');
      return;
    }
    if (draft.items.length === 0) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาเลือกรายการสินค้าในใบเสนอราคาก่อนบันทึก', 'Please add at least one item before saving'), 'warning');
      return;
    }
    // [PROMO_HINT_START]
    const mismatches = findMandatoryPackMismatches(draft.items, {
      catalogProducts: products,
    });
    if (mismatches.length > 0) {
      setSavePackConfirm({ open: true, mismatches });
      return;
    }
    // [PROMO_HINT_END]
    await executeSaveQuotation();
  };

  const handlePrintPdf = () => {
    printWithQuotationTitle(draft.quoteNumber, draft.customerName);
  };

  const handleOpenExportModal = () => {
    if (!draft.customerName.trim()) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาระบุชื่อลูกค้าก่อนบันทึกรูปภาพ', 'Please enter a customer name before exporting'), 'warning');
      return;
    }
    if (draft.items.length === 0) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาเลือกรายการสินค้าก่อนบันทึกรูปภาพ', 'Please add at least one item before exporting'), 'warning');
      return;
    }
    setExportModalOpen(true);
  };

  const handleShareImage = async () => {
    if (sharing) return;
    if (!draft.customerName.trim()) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาระบุชื่อลูกค้าก่อนแชร์ใบเสนอราคา', 'Please enter a customer name before sharing'), 'warning');
      return;
    }
    if (draft.items.length === 0) {
      onAlert(t('แจ้งเตือน', 'Notice'), t('กรุณาเลือกรายการสินค้าก่อนแชร์ใบเสนอราคา', 'Please add at least one item before sharing'), 'warning');
      return;
    }
    const target = exportRef.current;
    if (!target) {
      onAlert(t('ข้อผิดพลาด', 'Error'), t('ไม่พบต้นฉบับเอกสารสำหรับแชร์', 'Quotation preview element not found'), 'error');
      return;
    }

    const baseTitle = buildQuotationExportTitle(draft.quoteNumber, draft.customerName, 'QT');
    const finalFileName = buildExportFilename(baseTitle, 'jpeg', 'QT');
    setSharing(true);
    try {
      const { dataUrl, blob } = await renderElementToImageAsset(target, 'jpeg');
      const canUseWebShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof File !== 'undefined';

      if (canUseWebShare) {
        const file = new File([blob], finalFileName, {
          type: getExportMimeType('jpeg'),
        });
        const fileSupported =
          typeof navigator.canShare !== 'function' ||
          navigator.canShare({ files: [file] });
        if (fileSupported) {
          try {
            await navigator.share({
              files: [file],
              title: finalFileName,
            });
            return;
          } catch (shareErr) {
            const errName =
              shareErr && typeof shareErr === 'object'
                ? (shareErr as { name?: string }).name
                : '';
            if (errName === 'AbortError') return;
          }
        }
      }

      await triggerExportBlobDownload(blob, finalFileName, dataUrl);
      onAlert(
        t('เตรียมไฟล์สำหรับแชร์แล้ว', 'Image Ready to Share'),
        t(
          `ดาวน์โหลดรูปภาพ ${finalFileName} แล้ว คุณสามารถส่งไฟล์นี้ต่อทาง LINE หรืออีเมลได้ทันที`,
          `Downloaded ${finalFileName} for sharing.`
        ),
        'info'
      );
    } catch (err) {
      onAlert(
        t('ข้อผิดพลาด', 'Error'),
        t(
          `ไม่สามารถแชร์รูปภาพได้: ${err instanceof Error ? err.message : String(err)}`,
          `Unable to share image: ${err instanceof Error ? err.message : String(err)}`
        ),
        'error'
      );
    } finally {
      setSharing(false);
    }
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
        t('กรุณากรอกชื่อสินค้า หน่วยนับ และราคาให้ถูกต้อง', 'Please enter valid description, unit, and price'),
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
      const cashRate = parseFloat(normalizedCash.replace('%', '')) || 0;
      const cashEligible = isCashEligibleTerm(draft.paymentTerm) && cashRate > 0;
      const newItem: QuotationItem = {
        id: `custom-${Date.now()}`,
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
        includeCash: cashEligible,
        cashPercent: normalizedCash,
        note: cNote.trim() || '-',
      };

      onUpdateDraft((prev) => ({ ...prev, items: [...prev.items, newItem] }));
      pushProductNoteAlertBanner({
        productId: newItem.productId,
        code: newItem.code,
        name: newItem.name,
        note: newItem.note,
      });
      setCustomModalOpen(false);
      setCCode('');
      setCName('');
      setCPkg('-');
      setCUnit('ชิ้น');
      setCQty('1');
      setCPrice('');
      setCDiscount('0%');
      setCCash('3%');
      setCNote('-');
    } finally {
      setSavingCustom(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden print:block print:space-y-0 print:overflow-visible">
      {/* Top Toolbar */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 print:hidden">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            {isEditingMode
              ? t(`แก้ไขใบเสนอราคา (${draft.quoteNumber})`, `Edit Quotation (${draft.quoteNumber})`)
              : t('สร้างใบเสนอราคา', 'Quotation Builder')}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>{t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit Ltd., Part.')}</span>
            <span aria-hidden="true">·</span>
            <span>{draft.items.length} {t('รายการ', 'items')}</span>
            <span aria-hidden="true">·</span>
            <span>
              {t('ยอดสุทธิ', 'Net Total')}{' '}
              <strong className="text-[#1D1D1F] dark:text-white tabular-nums">
                {formatPrice(totals.grandTotal)} ฿
              </strong>
            </span>
            {lastAutoSavedAt && hasMeaningfulQuotationDraft(draft, isEditingMode) && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span
                  data-testid="qt-autosave-status"
                  className="w-full sm:w-auto inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums"
                >
                  <Check className="w-3 h-3 shrink-0" />
                  {t(
                    `บันทึกร่างอัตโนมัติ ${new Date(lastAutoSavedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`,
                    `Draft auto-saved ${new Date(lastAutoSavedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
                  )}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold macos-nav-active disabled:opacity-50 transition-all whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>
              {saving
                ? t('กำลังบันทึก...', 'Saving...')
                : isEditingMode
                  ? t('บันทึกการแก้ไข', 'Update Quote')
                  : t('บันทึกใบเสนอราคา', 'Save Quote')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileActionsOpen((prev) => !prev)}
            aria-expanded={mobileActionsOpen}
            aria-controls="qt-mobile-actions-panel"
            data-testid="qt-mobile-actions-toggle"
            className={`sm:hidden w-full min-h-[38px] inline-flex items-center justify-between gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all whitespace-nowrap cursor-pointer active:scale-[0.99] ${
              mobileActionsOpen
                ? 'bg-[#007AFF]/[0.08] dark:bg-[#0A84FF]/[0.14] border-[#007AFF]/30 dark:border-[#0A84FF]/35 text-[#007AFF] dark:text-[#409CFF]'
                : 'bg-[var(--macos-surface)] border-[var(--macos-hairline)] text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 opacity-75 shrink-0" aria-hidden="true">
                <Eye className="w-3.5 h-3.5" />
                <Printer className="w-3.5 h-3.5" />
                <FileImage className="w-3.5 h-3.5" />
                <Share2 className="w-3.5 h-3.5" />
              </span>
              <span>
                {mobileActionsOpen
                  ? t('ซ่อนเครื่องมือ', 'Hide actions')
                  : t('เครื่องมือเพิ่มเติม', 'More actions')}
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                mobileActionsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div
            id="qt-mobile-actions-panel"
            className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out sm:block sm:opacity-100 sm:mt-0 sm:pointer-events-auto ${
              mobileActionsOpen
                ? 'grid-rows-[1fr] opacity-100 mt-0'
                : 'grid-rows-[0fr] opacity-0 -mt-2 pointer-events-none sm:pointer-events-auto'
            }`}
          >
            <div className="min-h-0 overflow-hidden sm:overflow-visible">
              <div
                className={`grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 py-0.5 sm:py-0 ${
                  mobileActionsOpen ? 'visible' : 'invisible sm:visible'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setA4PreviewOpen(true)}
                  className="min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>{t('ดูตัวอย่าง', 'Preview')}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>{t('พิมพ์ / PDF', 'Print / PDF')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenExportModal}
                  className="min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileImage className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">{t('บันทึกรูป', 'Save Image')}</span>
                  <span className="hidden sm:inline">{t('บันทึกรูปภาพ', 'Export Image')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareImage()}
                  disabled={sharing}
                  className="min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] shadow-[0_1px_2px_rgba(0,0,0,0.04)] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>{sharing ? t('กำลังเตรียม...', 'Sharing...') : t('แชร์', 'Share')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Quotation Editor Content */}
      <div className="space-y-4 flex-1 min-h-0 overflow-y-auto scroll-touch pr-0.5 sm:pr-1 pb-4 print:hidden">
      {/* Auto-Saved Draft Restored Banner */}
      {draftRestoredAt && (
        <div
          role="status"
          data-testid="qt-draft-restored-banner"
          className="macos-inset-group border border-[#007AFF]/25 dark:border-[#0A84FF]/30 bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/[0.12] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] print:hidden"
        >
          <div className="flex items-center gap-2 font-medium min-w-0">
            <RotateCcw className="w-4 h-4 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
            <span className="break-words">
              {t(
                `กู้คืนร่างใบเสนอราคาล่าสุดอัตโนมัติแล้ว (บันทึกเมื่อ ${new Date(draftRestoredAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })})`,
                `Restored your unsaved quotation draft (saved ${new Date(draftRestoredAt).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' })})`
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onClearQuotation}
              className="px-3 py-1 rounded-full bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] font-semibold text-[#D70015] dark:text-[#FF453A] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors cursor-pointer"
            >
              {t('ล้างร่าง', 'Discard Draft')}
            </button>
            {onDismissRestoredBanner && (
              <button
                type="button"
                onClick={onDismissRestoredBanner}
                aria-label={t('ปิดแถบกู้คืนร่าง', 'Dismiss draft restored banner')}
                className="p-1.5 rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Edit Mode Lock Banner */}
      {isEditingMode && (
        <div className="macos-inset-group px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] print:hidden">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="w-4 h-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
            <span>
              {t(
                'โหมดแก้ไขใบเสนอราคาเลขที่',
                'Editing Quotation No.'
              )}{' '}
              <strong>{draft.quoteNumber}</strong> ·{' '}
              {t(
                'ระบบคงอยู่ที่หน้าแก้ไขใบเสนอราคานี้และไม่ซิงค์ทับใบอื่น',
                'Locked to this archived quotation without overwriting active selections'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onExitEditMode}
            className="px-3.5 py-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] font-semibold text-[#007AFF] dark:text-[#409CFF] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors cursor-pointer"
          >
            {t('ออกจากโหมดแก้ไข / สร้างใบใหม่', 'Exit Edit Mode / New Quote')}
          </button>
        </div>
      )}

      {/* Customer & Document Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 print:hidden">
        <div className="relative z-20 lg:col-span-7 macos-panel flex flex-col overflow-visible">
          <div className="px-4 py-2.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {t('ข้อมูลลูกค้า', 'Customer Information')}
            </h3>
            {canUseSmartSearch && pastQuotationsForCustomer.length > 0 && (
              <button
                type="button"
                onClick={() => setCustomerHistoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#007AFF]/10 dark:bg-[#0A84FF]/18 text-[#007AFF] dark:text-[#409CFF] hover:bg-[#007AFF]/15 dark:hover:bg-[#0A84FF]/25 border border-[#007AFF]/20 dark:border-[#0A84FF]/30 transition-colors cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('ประวัติราคาเดิม', 'Price History')} ({pastQuotationsForCustomer.length})
                </span>
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--macos-hairline)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline)]">
              <div className="relative px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('รหัสลูกค้า', 'Customer ID')}
                </label>
                <input
                  type="text"
                  value={draft.customerId}
                  onFocus={() => setCustIdSuggestionsOpen(true)}
                  onBlur={(e) => {
                    const rawCode = e.currentTarget.value;
                    const typedCode = rawCode.trim().toLowerCase();
                    if (typedCode) {
                      const matched = findMatchingCustomer(customers, rawCode);
                      if (
                        matched &&
                        (autoAppliedCustomerRef.current?.code !== typedCode ||
                          !draft.customerName.trim())
                      ) {
                        selectCustomer(matched);
                      }
                    }
                    scheduleBlurAction(() => {
                      setCustIdSuggestionsOpen(false);
                    });
                  }}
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
                    if (e.key === 'Enter') {
                      if (custIdSuggestionsOpen && custIdActiveIdx >= 0 && matchingCustById[custIdActiveIdx]) {
                        e.preventDefault();
                        selectCustomer(matchingCustById[custIdActiveIdx]);
                        return;
                      }
                      const exactMatch = findMatchingCustomer(customers, draft.customerId);
                      if (exactMatch) {
                        e.preventDefault();
                        selectCustomer(exactMatch);
                        return;
                      }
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
                    }
                  }}
                  placeholder={t('พิมพ์หรือเลือกรหัสลูกค้า...', 'Type or select customer ID...')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
                {custIdSuggestionsOpen && matchingCustById.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 macos-dropdown max-h-52 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)] z-30">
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
                        className={`w-full min-h-[44px] text-left px-3.5 py-2 text-xs hover:bg-[#F2F2F7] dark:hover:bg-[#323236] transition-colors ${
                          custIdActiveIdx === idx ? 'bg-[#007AFF]/10 dark:bg-[#0A84FF]/18' : ''
                        }`}
                      >
                        <div className="font-bold text-[#007AFF] dark:text-[#0A84FF]">
                          {c.code} · {c.name}
                          {c.branch ? ` (${c.branch})` : ''}
                        </div>
                        <div className="text-[11px] text-[var(--macos-text-secondary)] truncate">
                          {c.address}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('ชื่อลูกค้า *', 'Customer Name *')}
                </label>
                <input
                  type="text"
                  value={draft.customerName}
                  onFocus={() => setCustNameSuggestionsOpen(true)}
                  onBlur={(e) => {
                    const rawName = e.currentTarget.value;
                    const typedName = rawName.trim().toLowerCase();
                    if (typedName) {
                      const matched = findMatchingCustomer(customers, '', rawName);
                      if (
                        matched &&
                        (autoAppliedCustomerRef.current?.name !== typedName ||
                          !draft.customerId.trim())
                      ) {
                        selectCustomer(matched);
                      }
                    }
                    scheduleBlurAction(() => {
                      setCustNameSuggestionsOpen(false);
                    });
                  }}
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
                    if (e.key === 'Enter') {
                      if (custNameSuggestionsOpen && custNameActiveIdx >= 0 && matchingCustByName[custNameActiveIdx]) {
                        e.preventDefault();
                        selectCustomer(matchingCustByName[custNameActiveIdx]);
                        return;
                      }
                      const exactMatch = findMatchingCustomer(customers, '', draft.customerName);
                      if (exactMatch) {
                        e.preventDefault();
                        selectCustomer(exactMatch);
                        return;
                      }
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
                    }
                  }}
                  placeholder={t('ระบุชื่อร้าน / ลูกค้า...', 'Enter store / company name...')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
                {custNameSuggestionsOpen && matchingCustByName.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 macos-dropdown max-h-52 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)] z-30">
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
                        className={`w-full min-h-[44px] text-left px-3.5 py-2 text-xs hover:bg-[#F2F2F7] dark:hover:bg-[#323236] transition-colors ${
                          custNameActiveIdx === idx ? 'bg-[#007AFF]/10 dark:bg-[#0A84FF]/18' : ''
                        }`}
                      >
                        <div className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          [{c.code}] {c.name}
                          {c.branch ? ` (${c.branch})` : ''}
                        </div>
                        <div className="text-[11px] text-[var(--macos-text-secondary)] truncate">
                          {c.phone} · {c.shipping}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
              <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                {t('ที่อยู่', 'Address')}
              </label>
              <textarea
                rows={2}
                value={draft.customerAddress}
                onChange={(e) =>
                  onUpdateDraft((p) => ({ ...p, customerAddress: e.target.value }))
                }
                placeholder={t('ระบุที่อยู่ลูกค้า...', 'Enter customer address...')}
                className="w-full bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] resize-none focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline)]">
              <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('เบอร์โทร', 'Phone')}
                </label>
                <input
                  type="text"
                  value={draft.customerContact}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, customerContact: e.target.value }))
                  }
                  placeholder={t('เบอร์โทรศัพท์...', 'Phone number...')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
              </div>

              <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('การขนส่ง', 'Shipping')}
                </label>
                <input
                  type="text"
                  value={draft.customerShipping}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, customerShipping: e.target.value }))
                  }
                  placeholder={t('ระบุขนส่ง / วิธีจัดส่ง...', 'Logistics / delivery method...')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline)]">
              <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('สาขา', 'Branch')}
                </label>
                <input
                  type="text"
                  value={draft.customerBranch || ''}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, customerBranch: e.target.value }))
                  }
                  placeholder={t('สำนักงานใหญ่ / ชื่อสาขา', 'Head Office / Branch Name')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
              </div>

              <div
                className={`px-4 py-2.5 transition-colors rounded-b-[14px] sm:rounded-bl-none ${
                  draft.includeVat
                    ? 'bg-amber-50/75 dark:bg-amber-950/25 focus-within:bg-amber-50 dark:focus-within:bg-amber-950/35'
                    : 'focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05]'
                }`}
              >
                <label
                  className={`block text-[11px] font-semibold mb-0.5 ${
                    draft.includeVat
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[var(--macos-text-secondary)]'
                  }`}
                >
                  {draft.includeVat
                    ? t('เลขผู้เสียภาษี (สำหรับออกใบกำกับภาษี)', 'Tax ID (Tax Invoice)')
                    : t('เลขผู้เสียภาษี', 'Tax ID')}
                </label>
                <input
                  type="text"
                  value={draft.customerTaxId}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, customerTaxId: e.target.value }))
                  }
                  maxLength={20}
                  placeholder={t('เลขประจำตัวผู้เสียภาษี 13 หลัก...', '13-digit Tax ID...')}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-mono-nums text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Document Settings */}
        <div className="lg:col-span-5 macos-panel overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-[var(--macos-hairline)]">
            <h3 className="text-[13px] font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {t('รายละเอียดเอกสาร', 'Document Details')}
            </h3>
          </div>

          <div className="divide-y divide-[var(--macos-hairline)] flex-1 flex flex-col">
            <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline)]">
              <div className="px-4 py-2.5 bg-[#F2F2F7]/55 dark:bg-[#1E1E22]/55">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('เลขที่ใบเสนอราคา', 'Quotation No.')}
                </label>
                <input
                  type="text"
                  readOnly
                  value={draft.quoteNumber}
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                />
              </div>
              <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                  {t('วันที่', 'Date')}
                </label>
                <input
                  type="text"
                  value={draft.date}
                  onChange={(e) =>
                    onUpdateDraft((p) => ({ ...p, date: e.target.value }))
                  }
                  className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                />
              </div>
            </div>

            {(userRole === 'Sale' ||
              userRole === 'Admin' ||
              Boolean(draft.salesContact?.trim()) ||
              Boolean(draft.salesPhone?.trim())) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline)] bg-[#F2F2F7]/55 dark:bg-[#1E1E22]/55">
                <div className="px-4 py-2.5">
                  <label
                    htmlFor="qt-sales-contact"
                    className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5"
                  >
                    {t('ผู้ดูแล :', 'Caretaker :')}
                  </label>
                  <input
                    id="qt-sales-contact"
                    type="text"
                    readOnly
                    aria-readonly="true"
                    value={draft.salesContact || ''}
                    className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] cursor-not-allowed select-text focus:outline-none"
                  />
                </div>
                <div className="px-4 py-2.5">
                  <label
                    htmlFor="qt-sales-phone"
                    className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5"
                  >
                    {t('เบอร์โทร :', 'Phone :')}
                  </label>
                  <input
                    id="qt-sales-phone"
                    type="text"
                    readOnly
                    aria-readonly="true"
                    value={draft.salesPhone || ''}
                    placeholder="-"
                    className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums cursor-not-allowed select-text focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline)]">
              {(() => {
                const normalizedValidDays = normalizeValidDaysValue(draft.validDays);
                const presetValidDays = ['30', '60', '90'];
                const hasCustomValidDays =
                  Boolean(normalizedValidDays) &&
                  !presetValidDays.includes(normalizedValidDays);
                const normalizedTerm = normalizePaymentTermValue(draft.paymentTerm);
                const allowedTerms = ['เงินสด', '30', '60', '90'];
                const selectTermValue = allowedTerms.includes(normalizedTerm)
                  ? normalizedTerm
                  : '30';

                return (
                  <>
                    <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label
                        htmlFor="qt-valid-days"
                        className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5"
                      >
                        {t(`ยืนราคา(วัน) (ถึง ${expiryLabel})`, `Valid Days (Until ${expiryLabel})`)}
                      </label>
                      <select
                        id="qt-valid-days"
                        value={normalizedValidDays}
                        onChange={(e) =>
                          onUpdateDraft((p) => ({ ...p, validDays: e.target.value }))
                        }
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none cursor-pointer"
                      >
                        {hasCustomValidDays && (
                          <option value={normalizedValidDays} className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {t(`${normalizedValidDays} วัน`, `${normalizedValidDays} Days`)}
                          </option>
                        )}
                        <option value="30" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('30 วัน', '30 Days')}</option>
                        <option value="60" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('60 วัน', '60 Days')}</option>
                        <option value="90" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('90 วัน', '90 Days')}</option>
                      </select>
                    </div>

                    <div className="px-4 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label
                        htmlFor="qt-payment-term"
                        className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5"
                      >
                        {t('เงื่อนไขชำระ', 'Payment Terms')}
                      </label>
                      <select
                        id="qt-payment-term"
                        value={selectTermValue}
                        onChange={(e) => handlePaymentTermChange(e.target.value)}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none cursor-pointer"
                      >
                        <option value="เงินสด" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('เงินสด', 'Cash')}</option>
                        <option value="30" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('30 วัน', '30 Days')}</option>
                        <option value="60" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('60 วัน', '60 Days')}</option>
                        <option value="90" className="bg-white dark:bg-[#242428] text-[#1D1D1F] dark:text-[#F5F5F7]">{t('90 วัน', '90 Days')}</option>
                      </select>
                    </div>
                  </>
                );
              })()}
            </div>

            <div
              className={`min-h-[52px] flex-1 flex items-center justify-between gap-3 px-4 py-2.5 transition-colors ${
                draft.includeVat
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                  : 'bg-[#F5F5F7]/45 dark:bg-[#1E1E22]/35'
              }`}
            >
              <span
                id="qt-vat-label"
                onClick={() =>
                  onUpdateDraft((p) => ({ ...p, includeVat: !p.includeVat }))
                }
                className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer select-none min-w-0 flex-1 leading-snug"
              >
                {t('คิดVAT (ภาษีมูลค่าเพิ่ม 7%)', 'Include VAT (7%)')}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.includeVat}
                aria-labelledby="qt-vat-label"
                onClick={() =>
                  onUpdateDraft((p) => ({ ...p, includeVat: !p.includeVat }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer ${
                  draft.includeVat
                    ? 'bg-[#34C759] border-[#34C759] dark:bg-[#30D158] dark:border-[#30D158]'
                    : 'bg-[#D1D1D6] dark:bg-[#48484A] border-[var(--macos-hairline)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)] transition-transform duration-150 ${
                    draft.includeVat ? 'translate-x-[24px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Add Item Bar */}
      <div className="relative z-10 macos-panel p-3.5 sm:p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 sm:gap-3 overflow-visible print:hidden">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-search-input="true"
            value={productSearchQuery}
            onFocus={() => setProductSearchOpen(true)}
            onBlur={() => scheduleBlurAction(() => setProductSearchOpen(false))}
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
              'พิมพ์รหัสหรือชื่อสินค้าเพื่อเพิ่มลงใบเสนอราคา...',
              'Search by product code or name to add...'
            )}
            className="w-full min-h-[44px] sm:min-h-[38px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-full pl-10 pr-10 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
          />
          {productSearchQuery && (
            <button
              type="button"
              onClick={() => {
                setProductSearchQuery('');
                setProductSearchOpen(false);
                setQuickAddIdx(-1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] transition-colors"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          {productSearchOpen && productSearchQuery.trim() && (
            <div className="absolute left-0 right-0 top-full mt-1 macos-dropdown max-h-72 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)] z-30">
              {productSearchMatches.length === 0 ? (
                <div className="p-4 text-xs text-[var(--macos-text-secondary)] text-center">
                  {t('ไม่พบสินค้าที่ตรงกับคำค้นหา', 'No matching products found')}
                </div>
              ) : (
                productSearchMatches.map((p, idx) => {
                  const pastEntry = pastItemHistoryMap.get(normalizeItemCodeKey(p.code))?.[0] ?? null;
                  const noteAlert = detectProductNoteAlert(p.note);
                  return (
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
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 hover:bg-[#F2F2F7] dark:hover:bg-[#323236] transition-colors ${
                        quickAddIdx === idx ? 'bg-[#007AFF]/10 dark:bg-[#0A84FF]/18' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#007AFF] dark:text-[#0A84FF] truncate">
                          [{p.code}] {p.name}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {noteAlert && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF9500]/15 dark:bg-[#FF9F0A]/22 border border-[#FF9500]/35 text-[#9A4E00] dark:text-[#FFD60A] text-[10px] font-semibold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {t(noteAlert.badgeTh, noteAlert.badgeEn)}
                            </span>
                          )}
                          {pastEntry && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 text-[10px] font-semibold tabular-nums">
                              <Clock className="w-3 h-3" />
                              {t(`เดิม ${formatPrice(pastEntry.customPrice)} ฿`, `Last ${formatPrice(pastEntry.customPrice)} ฿`)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums">
                        {t('ราคา:', 'Price:')} {formatPrice(p.price)} ฿ / {p.unit} · {t('ส่วนลด:', 'Disc:')}{' '}
                        {p.discount} · {t('เงินสด:', 'Cash:')} {p.cashPercent}
                        {pastEntry && pastEntry.customDiscount && pastEntry.customDiscount !== '0%' && (
                          <> · {t(`ลดเดิม ${pastEntry.customDiscount}`, `Last disc ${pastEntry.customDiscount}`)}</>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setAllPickerQuery('');
              setPickerActiveIdx(0);
              setPickerSelectionAlert(null);
              setAllPickerOpen(true);
            }}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#1D1D1F] hover:bg-black dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>{t('ค้นหาสินค้าทั้งหมด', 'Browse Catalog')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomModalOpen(true)}
            className="flex-1 sm:flex-initial min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#F2F2F7] dark:hover:bg-[#323236] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t('เพิ่มสินค้าเอง', 'Custom Item')}</span>
          </button>
          <button
            type="button"
            onClick={onClearQuotation}
            className="flex-1 sm:flex-initial min-w-fit min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold bg-[#FF3B30]/[0.10] dark:bg-[#FF453A]/[0.16] border border-[#FF3B30]/20 dark:border-[#FF453A]/25 text-[#D70015] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.16] dark:hover:bg-[#FF453A]/[0.24] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t('ล้างรายการ', 'Clear Items')}</span>
          </button>
        </div>
      </div>

      {/* Items Editor (Desktop Table + Mobile Cards) */}
      <div className="macos-panel overflow-hidden print:hidden">
        {productNoteAlerts.length > 0 && (
          <div
            data-testid="qt-product-note-alerts"
            className="print:hidden border-b border-[#FF9500]/30 dark:border-[#FF9F0A]/35 bg-[#FF9500]/[0.11] dark:bg-[#FF9F0A]/[0.16] px-3.5 py-2 space-y-1.5"
          >
            {productNoteAlerts.map((entry) => (
              <div
                key={entry.id}
                role="alert"
                className="flex items-center justify-between gap-2 text-xs text-[#9A4E00] dark:text-[#FFD60A]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706] dark:text-[#FF9F0A]" />
                  <span className="min-w-0 break-words font-medium">
                    <strong className="font-mono-nums">{entry.code}</strong> · {entry.name} —{' '}
                    {t(entry.alert.messageTh, entry.alert.messageEn)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setProductNoteAlerts((prev) => prev.filter((a) => a.id !== entry.id))
                  }
                  aria-label={t('ปิดแถบแจ้งเตือนสินค้า', 'Dismiss product warning')}
                  className="shrink-0 min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md text-[#9A4E00] dark:text-[#FFD60A] hover:bg-[#FF9500]/20 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {/* [PROMO_HINT_START] */}
        {promoNotices.length > 0 && (
          <div className="print:hidden border-b border-amber-200/70 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/40 px-3.5 py-2 space-y-1.5">
            {promoNotices.map((notice) => (
              <div
                key={notice.id}
                role="status"
                className="flex items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-100"
              >
                <span className="min-w-0 break-words">
                  {t(notice.messageTh, notice.messageEn)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPromoNotices((prev) => prev.filter((n) => n.id !== notice.id))
                  }
                  aria-label={t('ปิดแจ้งเตือนโปรโมชั่น', 'Dismiss promo notice')}
                  className="shrink-0 min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md text-amber-800 dark:text-amber-300 hover:bg-amber-200/60 dark:hover:bg-amber-900/50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {/* [PROMO_HINT_END] */}
        {draft.items.length === 0 ? (
          <div className="py-12 px-4 text-center text-sm font-medium text-[var(--macos-text-secondary)]">
            {t(
              'ยังไม่มีรายการสินค้าในใบเสนอราคา · ค้นหาหรือเลือกจากหน้ารายการสินค้า',
              'No items in quotation yet · Search above or select from Price List'
            )}
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto overflow-y-auto max-h-[60vh] scroll-touch">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="macos-table-sticky-head">
                  <tr className="font-bold text-center">
                    <th className="p-3 text-center w-10 whitespace-nowrap">No.</th>
                    <th className="p-3 text-center whitespace-nowrap">{t('รหัสสินค้า', 'Code')}</th>
                    <th className="p-3 text-center min-w-[230px]">{t('รายละเอียดสินค้า', 'Description')}</th>
                    <th className="p-3 text-center min-w-[116px] w-32 whitespace-nowrap">{t('จำนวน', 'Qty')}</th>
                    <th className="p-3 text-center w-20 whitespace-nowrap">{t('หน่วย', 'Unit')}</th>
                    <th className="p-3 text-center w-28 whitespace-nowrap">{t('ราคา', 'Price')}</th>
                    <th className="p-3 text-center w-24 whitespace-nowrap">{t('ส่วนลด', 'Discount')}</th>
                    <th className="p-3 text-center w-24 whitespace-nowrap">{t('ลดพิเศษ %', 'Extra %')}</th>
                    <th className="p-3 text-center w-20 whitespace-nowrap">{t('สถานะ', 'Status')}</th>
                    <th className="p-3 text-center w-16 whitespace-nowrap">{t('เงินสด', 'Cash')}</th>
                    <th className="p-3 text-center w-28 whitespace-nowrap">{t('จำนวนเงิน', 'Amount')}</th>
                    <th className="p-3 text-center w-24 whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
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
                    const itemHistory =
                      pastItemHistoryMap.get(normalizeItemCodeKey(item.code)) || [];
                    const latestPast = itemHistory[0] || null;
                    const priceDiffers =
                      latestPast !== null &&
                      Math.abs(latestPast.customPrice - item.basePrice) > 0.009;
                    const applyPastPrice = (past: CustomerItemPriceHistoryEntry) => {
                      updateItem(item.id, {
                        customPrice: past.customPrice,
                        customDiscount: past.customDiscount,
                        itemDiscVal: past.itemDiscVal,
                        statusMode: past.statusMode,
                        includeCash: past.includeCash,
                        cashPercent: past.cashPercent,
                      });
                      onAlert(
                        t('ใช้ราคาเดิมแล้ว', 'Applied Past Price'),
                        t(
                          `นำราคาเดิมของลูกค้านี้มาใช้: ${formatPrice(past.customPrice)} บาท (${past.customDiscount && past.customDiscount !== '0%' ? `ส่วนลด ${past.customDiscount}` : 'ราคาปกติ'}${past.itemDiscVal > 0 ? ` · ลดเพิ่ม ${past.itemDiscVal}%` : ''}${past.includeCash ? ` · เงินสด ${past.cashPercent}` : ''}) จากใบ ${past.quoteNumber}`,
                          `Applied customer past price: ${formatPrice(past.customPrice)} THB from ${past.quoteNumber}`
                        ),
                        'info'
                      );
                    };
                    return (
                      <React.Fragment key={item.id}>
                      <tr className="align-middle">
                        <td className="p-2.5 text-center font-medium tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="p-2.5 font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF] whitespace-nowrap">
                          <div>{item.code}</div>
                          {/* [PROMO_HINT_START] */}
                          {isAutoPromoFreeRowId(item.id) && (
                            <span className="print:hidden mt-0.5 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-[#34C759]/[0.14] dark:bg-[#30D158]/[0.20] text-[#1D5E2E] dark:text-[#A9F0BA]">
                              <Gift className="w-2.5 h-2.5" />
                              {t('แถมอัตโนมัติ', 'Auto Free')}
                            </span>
                          )}
                          {/* [PROMO_HINT_END] */}
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            data-qt-row={idx}
                            data-qt-col={0}
                            value={item.name}
                            onChange={(e) => updateItem(item.id, { name: e.target.value })}
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 0)}
                            className="w-full bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                        </td>
                        <td className="p-2.5">
                          {/* [PROMO_HINT_START] */}
                          {(() => {
                            const packRule =
                              item.statusMode === 'normal' ? packRuleMap.get(item.id) : undefined;
                            const isPackEnforced =
                              packRule?.status === 'enforced' && packRule.packSize !== null;
                            const isPackWarning = packRule?.status === 'warning';
                            const isPackMismatch =
                              isPackEnforced && !isQtyMultipleOfPack(item.qty, packRule.packSize!);
                            const qtyInput = (
                              <NumericInputCell
                                value={item.qty}
                                step="0.01"
                                min={0.01}
                                commitOnType={!isPackEnforced}
                                dataQtRow={idx}
                                dataQtCol={1}
                                ariaLabel={t(`จำนวน ${item.name}`, `Quantity ${item.name}`)}
                                onKeyDown={(e) => handleTableCellKeyDown(e, idx, 1)}
                                normalizeOnBlur={(raw) => parseQtyValue(raw)}
                                onCommit={(val) => handleCommitQty(item, val)}
                                className="w-full min-w-[44px] text-center bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                              />
                            );
                            if (!packRule) return qtyInput;
                            return (
                              <div className="space-y-1">
                                {isPackEnforced ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleStepPackQty(item, -1)}
                                      disabled={item.qty <= packRule.packSize!}
                                      aria-label={t(
                                        `ลดจำนวน ${item.name} ทีละ ${formatPromoNumCompact(packRule.packSize!)}`,
                                        `Decrease ${item.name} by ${formatPromoNumCompact(packRule.packSize!)}`
                                      )}
                                      className="print:hidden shrink-0 w-6 h-[26px] inline-flex items-center justify-center rounded-md border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    {qtyInput}
                                    <button
                                      type="button"
                                      onClick={() => handleStepPackQty(item, 1)}
                                      aria-label={t(
                                        `เพิ่มจำนวน ${item.name} ทีละ ${formatPromoNumCompact(packRule.packSize!)}`,
                                        `Increase ${item.name} by ${formatPromoNumCompact(packRule.packSize!)}`
                                      )}
                                      className="print:hidden shrink-0 w-6 h-[26px] inline-flex items-center justify-center rounded-md border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  qtyInput
                                )}
                                <div
                                  className={`print:hidden text-[10px] leading-tight font-semibold text-center break-words ${
                                    isPackWarning || isPackMismatch
                                      ? 'text-[#B25000] dark:text-[#FF9F0A]'
                                      : 'text-[#00408A] dark:text-[#9FD0FF]'
                                  }`}
                                >
                                  {t(packRule.badgeTh, packRule.badgeEn)}
                                </div>
                              </div>
                            );
                          })()}
                          {/* [PROMO_HINT_END] */}
                        </td>
                        <td className="p-2.5">
                          <div className="space-y-1">
                            <input
                              type="text"
                              data-qt-row={idx}
                              data-qt-col={2}
                              value={item.unit}
                              onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 2)}
                              className="w-full text-center bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                            />
                          </div>
                        </td>
                        <td className="p-2.5">
                          <NumericInputCell
                            value={displayedPrice}
                            disabled={disabled}
                            step="0.01"
                            min={0}
                            dataQtRow={idx}
                            dataQtCol={3}
                            ariaLabel={t(`ราคา ${item.name}`, `Price ${item.name}`)}
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 3)}
                            normalizeOnBlur={(raw) => {
                              const n = parseFloat(raw);
                              return Number.isFinite(n) ? Math.max(0, n) : 0;
                            }}
                            onCommit={(val) => updateItem(item.id, { customPrice: val })}
                            className="w-full text-right bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs font-bold tabular-nums disabled:opacity-50 text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                          {/* [PROMO_HINT_START] */}
                          {promoTracking[item.id]?.appliedMode === 'unitPrice' &&
                            promoTracking[item.id]?.appliedUnitPrice !== undefined &&
                            promoTracking[item.id]?.appliedUnitPrice !== null &&
                            Math.abs(
                              (Number(item.customPrice) || 0) -
                                (promoTracking[item.id].appliedUnitPrice as number)
                            ) < 0.005 && (
                              <div className="print:hidden mt-1 text-[10px] leading-tight font-semibold text-right text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                                {t(
                                  promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                  promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                                )}
                              </div>
                            )}
                          {/* [PROMO_HINT_END] */}
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            disabled={disabled}
                            data-qt-row={idx}
                            data-qt-col={4}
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
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 4)}
                            className="w-full text-center bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs disabled:opacity-50 text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                          {/* [PROMO_HINT_START] */}
                          {promoTracking[item.id]?.appliedMode === 'replace' &&
                            parseBaseDiscountInfo(item.customDiscount).displayLabel ===
                              parseBaseDiscountInfo(
                                promoTracking[item.id].appliedCustomDiscount ?? ''
                              ).displayLabel && (
                              <div className="print:hidden mt-1 text-[10px] leading-tight font-semibold text-center text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                                {t(
                                  promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                  promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                                )}
                              </div>
                            )}
                          {/* [PROMO_HINT_END] */}
                        </td>
                        <td className="p-2.5">
                          <NumericInputCell
                            value={item.itemDiscVal}
                            disabled={disabled}
                            step="0.01"
                            min={0}
                            max={100}
                            emptyAsZero
                            placeholder="0"
                            dataQtRow={idx}
                            dataQtCol={5}
                            ariaLabel={t(`ลดพิเศษ ${item.name}`, `Extra discount ${item.name}`)}
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 5)}
                            normalizeOnBlur={(raw) => {
                              const n = parseFloat(raw);
                              return Number.isFinite(n)
                                ? Math.min(100, Math.max(0, n))
                                : 0;
                            }}
                            onCommit={(val) => updateItem(item.id, { itemDiscVal: val })}
                            className="w-full text-center bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1 text-xs tabular-nums disabled:opacity-50 text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                          {/* [PROMO_HINT_START] */}
                          {promoTracking[item.id]?.appliedMode === 'extra' &&
                            promoTracking[item.id]?.appliedDiscountPct !== undefined &&
                            promoTracking[item.id]?.appliedDiscountPct !== null &&
                            Math.abs(
                              (Number(item.itemDiscVal) || 0) -
                                (promoTracking[item.id].appliedDiscountPct as number)
                            ) < 1e-9 && (
                              <div className="print:hidden mt-1 text-[10px] leading-tight font-semibold text-center text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                                {t(
                                  promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                  promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                                )}
                              </div>
                            )}
                          {/* [PROMO_HINT_END] */}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            data-qt-row={idx}
                            data-qt-col={6}
                            onClick={() => toggleItemStatus(item)}
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 6)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                              item.statusMode === 'free'
                                ? 'bg-[#34C759] dark:bg-[#30D158] text-white'
                                : item.statusMode === 'dash'
                                  ? 'bg-[#FF9500] text-white'
                                  : 'bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7]'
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
                            data-qt-row={idx}
                            data-qt-col={7}
                            disabled={disabled || cashRate <= 0}
                            checked={cashRate > 0 && item.includeCash}
                            onChange={(e) =>
                              updateItem(item.id, { includeCash: e.target.checked })
                            }
                            onKeyDown={(e) => handleTableCellKeyDown(e, idx, 7)}
                            aria-label={t(`คิดส่วนลดเงินสด ${item.name}`, `Cash discount ${item.name}`)}
                            className="w-4 h-4 rounded text-emerald-600 disabled:opacity-40"
                          />
                        </td>
                        <td className="p-2.5 text-right font-bold tabular-nums whitespace-nowrap text-[#1D1D1F] dark:text-[#F5F5F7]">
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
                              className="p-1 rounded-md text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#E5E5EA]/70 dark:hover:text-[#F5F5F7] dark:hover:bg-[#48484A] disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.items.length - 1}
                              onClick={() => moveItem(idx, 1)}
                              title={t('ย้ายลง', 'Move down')}
                              aria-label={t(`ย้าย ${item.name} ลง`, `Move ${item.name} down`)}
                              className="p-1 rounded-md text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#E5E5EA]/70 dark:hover:text-[#F5F5F7] dark:hover:bg-[#48484A] disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              data-qt-row={idx}
                              data-qt-col={8}
                              onClick={() => removeItem(item.id)}
                              onKeyDown={(e) => handleTableCellKeyDown(e, idx, 8)}
                              aria-label={t(`ลบ ${item.name}`, `Remove ${item.name}`)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-[#FF3B30]/[0.08] dark:hover:bg-[#FF453A]/20 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {latestPast && (
                        <tr className="bg-amber-50/70 dark:bg-amber-950/25">
                          <td colSpan={11} className="px-3 py-1.5 border-t border-amber-200/60 dark:border-amber-900/50">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-950 dark:text-amber-100">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 tabular-nums">
                                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span className="font-semibold">
                                  {t('ราคาล่าสุดที่เคยเสนอร้านนี้:', 'Last quoted to this customer:')}
                                </span>
                                <span className="font-bold text-amber-800 dark:text-amber-300">
                                  {formatPrice(latestPast.customPrice)} {t('บาท', 'THB')}
                                </span>
                                <span>
                                  · {t('ส่วนลด', 'Disc')} {latestPast.customDiscount || '0%'}
                                </span>
                                {latestPast.itemDiscVal > 0 && (
                                  <span>
                                    · {t('ลดเพิ่ม', 'Extra')} {latestPast.itemDiscVal}%
                                  </span>
                                )}
                                {latestPast.includeCash && (
                                  <span>
                                    · {t('เงินสด', 'Cash')} {latestPast.cashPercent}
                                  </span>
                                )}
                                <span className="text-[#6E6E73] dark:text-[#D1D1D6]">
                                  {t('จากใบ', 'from')}{' '}
                                  <strong className="font-mono-nums text-[#0071E3] dark:text-[#409CFF]">
                                    {latestPast.quoteNumber}
                                  </strong>{' '}
                                  ({latestPast.date})
                                </span>
                                {priceDiffers && (
                                  <span className="italic text-[#6E6E73] dark:text-[#D1D1D6]">
                                    · {t('ราคาปัจจุบันในระบบ', 'Catalog price')} {formatPrice(item.basePrice)} {t('บาท', 'THB')}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => applyPastPrice(latestPast)}
                                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors whitespace-nowrap"
                                >
                                  {t('ใช้ราคานี้', 'Use this price')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPriceHistoryTarget({
                                      itemId: item.id,
                                      code: item.code,
                                      name: item.name,
                                      basePrice: item.basePrice,
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-[#3A3A3C] border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-[#48484A] transition-colors whitespace-nowrap"
                                >
                                  {t('ดูประวัติย้อนหลัง', 'View history')} ({itemHistory.length})
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      {/* [PROMO_HINT_START] */}
                      {(() => {
                        const promoNode = renderPromoBadgeAndControls(item, false);
                        if (!promoNode) return null;
                        return (
                          <tr className="print:hidden">
                            <td colSpan={12} className="px-3 py-1.5 border-t border-[var(--macos-hairline-subtle)]">
                              {promoNode}
                            </td>
                          </tr>
                        );
                      })()}
                      {/* [PROMO_HINT_END] */}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--macos-hairline-subtle)]">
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
                const itemHistory =
                  pastItemHistoryMap.get(normalizeItemCodeKey(item.code)) || [];
                const latestPast = itemHistory[0] || null;
                const priceDiffers =
                  latestPast !== null &&
                  Math.abs(latestPast.customPrice - item.basePrice) > 0.009;
                const applyPastPrice = (past: CustomerItemPriceHistoryEntry) => {
                  updateItem(item.id, {
                    customPrice: past.customPrice,
                    customDiscount: past.customDiscount,
                    itemDiscVal: past.itemDiscVal,
                    statusMode: past.statusMode,
                    includeCash: past.includeCash,
                    cashPercent: past.cashPercent,
                  });
                  onAlert(
                    t('ใช้ราคาเดิมแล้ว', 'Applied Past Price'),
                    t(
                      `นำราคาเดิม: ${formatPrice(past.customPrice)} บาท (${past.customDiscount && past.customDiscount !== '0%' ? `ลด ${past.customDiscount}` : 'ปกติ'}) จากใบ ${past.quoteNumber} มาใช้แล้ว`,
                      `Applied customer past price: ${formatPrice(past.customPrice)} THB`
                    ),
                    'info'
                  );
                };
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
                  <div className="p-3.5 space-y-2.5 bg-[var(--macos-surface)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono-nums font-bold text-[#007AFF] dark:text-[#0A84FF]">
                          #{idx + 1} · {item.code}
                        </span>
                        {/* [PROMO_HINT_START] */}
                        {isAutoPromoFreeRowId(item.id) && (
                          <span className="print:hidden inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#34C759]/[0.14] dark:bg-[#30D158]/[0.20] text-[#1D5E2E] dark:text-[#A9F0BA]">
                            <Gift className="w-2.5 h-2.5" />
                            {t('แถมอัตโนมัติ', 'Auto Free')}
                          </span>
                        )}
                        {/* [PROMO_HINT_END] */}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {formatPrice(calc.lineTotal)} ฿
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={t(`ลบ ${item.name}`, `Remove ${item.name}`)}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#FF3B30] bg-[#FF3B30]/[0.08] dark:bg-[#FF453A]/[0.14]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {latestPast && (
                      <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 space-y-1.5 text-[11px] text-amber-950 dark:text-amber-100">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums leading-snug">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="font-semibold">
                            {t('ราคาล่าสุด:', 'Last price:')}
                          </span>
                          <span className="font-bold text-amber-800 dark:text-amber-300">
                            {formatPrice(latestPast.customPrice)} {t('บาท', 'THB')}
                          </span>
                          <span>· {t('ลด', 'Disc')} {latestPast.customDiscount || '0%'}</span>
                          {latestPast.itemDiscVal > 0 && (
                            <span>· {t('ลดเพิ่ม', 'Extra')} {latestPast.itemDiscVal}%</span>
                          )}
                          {latestPast.includeCash && (
                            <span>· {t('เงินสด', 'Cash')} {latestPast.cashPercent}</span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[#6E6E73] dark:text-[#D1D1D6] tabular-nums">
                          {t('จากใบ', 'From')}{' '}
                          <strong className="font-mono-nums text-[#0071E3] dark:text-[#409CFF]">
                            {latestPast.quoteNumber}
                          </strong>{' '}
                          ({latestPast.date})
                          {priceDiffers && (
                            <span>
                              {' '}
                              · {t('ราคาระบบ', 'Catalog')} {formatPrice(item.basePrice)} {t('บาท', 'THB')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => applyPastPrice(latestPast)}
                            className="flex-1 min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            {t('ใช้ราคานี้', 'Use this price')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPriceHistoryTarget({
                                itemId: item.id,
                                code: item.code,
                                name: item.name,
                                basePrice: item.basePrice,
                              })
                            }
                            className="flex-1 min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-[#3A3A3C] border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                          >
                            {t('ดูประวัติย้อนหลัง', 'View history')} ({itemHistory.length})
                          </button>
                        </div>
                      </div>
                    )}

                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-3 py-2 text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                    />

                    {/* [PROMO_HINT_START] */}
                    {(() => {
                      const packRule =
                        item.statusMode === 'normal' ? packRuleMap.get(item.id) : undefined;
                      const isPackEnforced =
                        packRule?.status === 'enforced' && packRule.packSize !== null;
                      const isPackWarning = packRule?.status === 'warning';
                      const isPackMismatch =
                        isPackEnforced && !isQtyMultipleOfPack(item.qty, packRule.packSize!);
                      const mobileQtyInput = (
                        <NumericInputCell
                          value={item.qty}
                          step="0.01"
                          min={0.01}
                          commitOnType={!isPackEnforced}
                          ariaLabel={t(`จำนวน ${item.name}`, `Quantity ${item.name}`)}
                          normalizeOnBlur={(raw) => parseQtyValue(raw)}
                          onCommit={(val) => handleCommitQty(item, val)}
                          className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1.5 text-base sm:text-sm text-center font-bold tabular-nums focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                        />
                      );
                      const mobileUnitEl = (
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--macos-text-secondary)] mb-0.5">
                            {t('หน่วย', 'Unit')}
                          </label>
                          <input
                            type="text"
                            value={item.unit}
                            onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                            className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1.5 text-base sm:text-sm text-center focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                        </div>
                      );
                      const mobilePriceEl = (
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--macos-text-secondary)] mb-0.5">
                            {t('ราคา', 'Price')}
                          </label>
                          <NumericInputCell
                            value={displayedPrice}
                            disabled={disabled}
                            step="0.01"
                            min={0}
                            ariaLabel={t(`ราคา ${item.name}`, `Price ${item.name}`)}
                            normalizeOnBlur={(raw) => {
                              const n = parseFloat(raw);
                              return Number.isFinite(n) ? Math.max(0, n) : 0;
                            }}
                            onCommit={(val) => updateItem(item.id, { customPrice: val })}
                            className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2 py-1.5 text-base sm:text-sm text-right font-bold tabular-nums disabled:opacity-50 focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                          />
                          {promoTracking[item.id]?.appliedMode === 'unitPrice' &&
                            promoTracking[item.id]?.appliedUnitPrice !== undefined &&
                            promoTracking[item.id]?.appliedUnitPrice !== null &&
                            Math.abs(
                              (Number(item.customPrice) || 0) -
                                (promoTracking[item.id].appliedUnitPrice as number)
                            ) < 0.005 && (
                              <div className="print:hidden mt-1 text-[10.5px] leading-tight font-semibold text-right text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                                {t(
                                  promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                  promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                                )}
                              </div>
                            )}
                        </div>
                      );
                      if (isPackEnforced) {
                        return (
                          <div className="space-y-2">
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <label className="text-[11px] font-medium text-[var(--macos-text-secondary)]">
                                  {t('จำนวน', 'Qty')}
                                </label>
                                <span
                                  className={`print:hidden text-[10.5px] font-semibold ${
                                    isPackMismatch
                                      ? 'text-[#B25000] dark:text-[#FF9F0A]'
                                      : 'text-[#00408A] dark:text-[#9FD0FF]'
                                  }`}
                                >
                                  {t(packRule.badgeTh, packRule.badgeEn)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStepPackQty(item, -1)}
                                  disabled={item.qty <= packRule.packSize!}
                                  aria-label={t(
                                    `ลดจำนวน ${item.name} ทีละ ${formatPromoNumCompact(packRule.packSize!)}`,
                                    `Decrease ${item.name} by ${formatPromoNumCompact(packRule.packSize!)}`
                                  )}
                                  className="print:hidden shrink-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                {mobileQtyInput}
                                <button
                                  type="button"
                                  onClick={() => handleStepPackQty(item, 1)}
                                  aria-label={t(
                                    `เพิ่มจำนวน ${item.name} ทีละ ${formatPromoNumCompact(packRule.packSize!)}`,
                                    `Increase ${item.name} by ${formatPromoNumCompact(packRule.packSize!)}`
                                  )}
                                  className="print:hidden shrink-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] active:scale-95 cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              {mobileUnitEl}
                              {mobilePriceEl}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--macos-text-secondary)] mb-0.5">
                              {t('จำนวน', 'Qty')}
                            </label>
                            {mobileQtyInput}
                            {isPackWarning && packRule && (
                              <div className="print:hidden mt-1 text-[10px] leading-tight font-semibold text-center text-[#B25000] dark:text-[#FF9F0A] break-words">
                                {t(packRule.badgeTh, packRule.badgeEn)}
                              </div>
                            )}
                          </div>
                          {mobileUnitEl}
                          {mobilePriceEl}
                        </div>
                      );
                    })()}
                    {/* [PROMO_HINT_END] */}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--macos-text-secondary)] mb-0.5">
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
                          className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-center disabled:opacity-50 focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                        />
                        {/* [PROMO_HINT_START] */}
                        {promoTracking[item.id]?.appliedMode === 'replace' &&
                          parseBaseDiscountInfo(item.customDiscount).displayLabel ===
                            parseBaseDiscountInfo(
                              promoTracking[item.id].appliedCustomDiscount ?? ''
                            ).displayLabel && (
                            <div className="print:hidden mt-1 text-[10.5px] leading-tight font-semibold text-center text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                              {t(
                                promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                              )}
                            </div>
                          )}
                        {/* [PROMO_HINT_END] */}
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--macos-text-secondary)] mb-0.5">
                          {t('ลดพิเศษ %', 'Extra %')}
                        </label>
                        <NumericInputCell
                          value={item.itemDiscVal}
                          disabled={disabled}
                          step="0.01"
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
                          className="w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-lg px-2.5 py-1.5 text-base sm:text-xs text-center tabular-nums disabled:opacity-50 focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                        />
                        {/* [PROMO_HINT_START] */}
                        {promoTracking[item.id]?.appliedMode === 'extra' &&
                          promoTracking[item.id]?.appliedDiscountPct !== undefined &&
                          promoTracking[item.id]?.appliedDiscountPct !== null &&
                          Math.abs(
                            (Number(item.itemDiscVal) || 0) -
                              (promoTracking[item.id].appliedDiscountPct as number)
                          ) < 1e-9 && (
                            <div className="print:hidden mt-1 text-[10.5px] leading-tight font-semibold text-center text-[#1D5E2E] dark:text-[#A9F0BA] break-words">
                              {t(
                                promoTracking[item.id].appliedPromoBadgeTh || 'โปรโมชั่น',
                                promoTracking[item.id].appliedPromoBadgeEn || 'Promo'
                              )}
                            </div>
                          )}
                        {/* [PROMO_HINT_END] */}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 items-stretch">
                      <button
                        type="button"
                        onClick={() => toggleItemStatus(item)}
                        className={`min-h-[42px] px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          item.statusMode === 'free'
                            ? 'bg-[#34C759] dark:bg-[#30D158] text-white'
                            : item.statusMode === 'dash'
                              ? 'bg-[#FF9500] text-white'
                              : 'bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7]'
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
                        className={`min-h-[42px] flex items-center justify-between gap-2 px-3 rounded-lg border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] ${
                          disabled || cashRate <= 0
                            ? 'opacity-50 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                      >
                        <span className="text-xs font-medium text-[#1D1D1F] dark:text-[#D1D1D6]">
                          {cashRate > 0 ? t(`เงินสด (${item.cashPercent})`, `Cash (${item.cashPercent})`) : t('ไม่มีเงินสด', 'No Cash Disc.')}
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
                    {/* [PROMO_HINT_START] */}
                    {renderPromoBadgeAndControls(item, true)}
                    {/* [PROMO_HINT_END] */}
                  </div>
                  </SwipeableRow>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Bottom Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 print:hidden">
        <div className="lg:col-span-7 macos-panel overflow-hidden flex flex-col justify-between">
          <div className="px-4 py-2.5 border-b border-[var(--macos-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="block text-[13px] font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {t('หมายเหตุเอกสาร', 'Document Remarks')}
            </label>
            <span className="text-[11px] text-[var(--macos-text-secondary)]">
              {t('พิมพ์ใหม่ระบบจะจดจำและเพิ่มเป็นเงื่อนไขอัตโนมัติ', 'New remarks are auto-detected & added to conditions')}
            </span>
          </div>
          {presetRemarks.length > 0 && (
            <div className="px-4 pt-2.5 flex flex-wrap items-center gap-1.5">
              {presetRemarks.map((presetText) => {
                const isSelected = draft.note?.trim() === presetText;
                return (
                  <button
                    key={presetText}
                    type="button"
                    onClick={() => onUpdateDraft((p) => ({ ...p, note: presetText }))}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF] shadow-xs'
                        : 'bg-[#F2F2F7] dark:bg-[#323236] text-[#1D1D1F]/80 dark:text-[#F5F5F7]/85 hover:bg-[#E5E5EA] dark:hover:bg-[#48484A]'
                    }`}
                  >
                    <span>{presetText}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="px-4 py-3 flex-1 flex items-center focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
            <input
              type="text"
              value={draft.note}
              onChange={(e) =>
                onUpdateDraft((p) => ({ ...p, note: e.target.value }))
              }
              onBlur={(e) => persistPresetRemark(e.currentTarget.value)}
              placeholder={t('ระบุหมายเหตุเพิ่มเติม หรือคลิกเงื่อนไขด้านบน...', 'Add remarks or click condition chips above...')}
              className="w-full min-h-[34px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
            />
          </div>
          <div className="px-4 py-3 border-t border-[var(--macos-hairline)] bg-[#F5F5F7]/55 dark:bg-[#1E1E22]/45 text-xs sm:text-sm">
            <span className="font-semibold text-[var(--macos-text-secondary)]">
              {t('ตัวอักษร:', 'Amount in Words:')}{' '}
            </span>
            <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
              ({getQuotationWords(totals.grandTotal, lang)})
            </strong>
          </div>
          <div className="px-4 py-3 border-t border-[var(--macos-hairline)] bg-[#FF9500]/[0.05] dark:bg-[#FF9F0A]/[0.08] space-y-1.5 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label
                htmlFor="qt-internal-note"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                <Lock className="w-3.5 h-3.5 shrink-0 text-[#D97706] dark:text-[#FF9F0A]" />
                <span>{t('หมายเหตุภายใน', 'Internal Note')}</span>
              </label>
              <span className="text-[11px] font-medium text-[#9A4E00] dark:text-[#FFD60A]">
                {t('บันทึกสำหรับทีมขาย/แอดมิน', 'Internal team notes')}
              </span>
            </div>
            <textarea
              id="qt-internal-note"
              rows={2}
              value={draft.internalNote || ''}
              onChange={(e) =>
                onUpdateDraft((p) => ({ ...p, internalNote: e.target.value }))
              }
              placeholder={t(
                'เช่น เหตุผลที่ให้ราคาพิเศษ, วันนัดส่งสินค้า, เงื่อนไขภายใน (ไม่พิมพ์ลง A4)...',
                'e.g. pricing rationale, scheduled delivery date, internal reminder (never printed on A4)...'
              )}
              className="w-full rounded-lg border border-[var(--macos-hairline)] bg-[var(--macos-surface)] dark:bg-[#2C2C2E] px-3 py-2 text-base sm:text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] resize-y focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
            />
          </div>
        </div>

        <div className="lg:col-span-5 macos-panel overflow-hidden divide-y divide-[var(--macos-hairline-subtle)] text-xs sm:text-sm">
          <div className="px-4 py-2.5 border-b border-[var(--macos-hairline)]">
            <h3 className="text-[13px] font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {t('สรุปยอดเงิน', 'Summary')}
            </h3>
          </div>
          <div className="px-4 py-2.5 flex justify-between text-[var(--macos-text-secondary)]">
            <span>{t('รวมเป็นเงิน', 'Subtotal')}</span>
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
              {formatPrice(totals.beforeDiscount)} ฿
            </span>
          </div>
          <div className="px-4 py-2.5 flex justify-between text-[var(--macos-text-secondary)]">
            <span>{t('หักส่วนลด', 'Less Discount')}</span>
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
              {formatPrice(totals.discountTotal)} ฿
            </span>
          </div>
          <div className="px-4 py-2.5 flex justify-between text-[#1D1D1F] dark:text-[#D1D1D6]">
            <span className="font-medium">{t('จำนวนเงินหลังหักส่วนลด', 'Net After Discount')}</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(totals.subtotal)} ฿
            </span>
          </div>
          {draft.includeVat && (
            <div className="px-4 py-2.5 flex justify-between text-[#1D1D1F] dark:text-[#D1D1D6]">
              <span className="font-medium">{t('จำนวนภาษีมูลค่าเพิ่ม 7.00%', 'VAT 7.00%')}</span>
              <span className="font-semibold tabular-nums">
                {formatPrice(totals.vatAmount)} ฿
              </span>
            </div>
          )}
          <div className="px-4 py-3 flex justify-between text-base font-bold text-[#1D1D1F] dark:text-white bg-[#F5F5F7]/55 dark:bg-[#1E1E22]/45 border-t border-[var(--macos-hairline)]">
            <span>{t('รวมเป็นเงินสุทธิ', 'Grand Total')}</span>
            <span className="tabular-nums text-[#007AFF] dark:text-[#0A84FF]">
              {formatPrice(totals.grandTotal)} ฿
            </span>
          </div>
        </div>
      </div>
      </div>

      {/* Hidden Off-screen Print & Export A4 Sheet */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none print:static print:left-0">
        <div ref={exportRef}>
          <QuotationA4Sheet
            id="a4-print-root"
            quoteNumber={draft.quoteNumber}
            date={draft.date}
            customerId={draft.customerId}
            customerName={draft.customerName}
            customerBranch={draft.customerBranch}
            customerAddress={draft.customerAddress}
            customerTaxId={draft.customerTaxId}
            customerContact={draft.customerContact}
            customerShipping={draft.customerShipping}
            validDays={draft.validDays}
            paymentTerm={draft.paymentTerm}
            salesContact={draft.salesContact}
            salesPhone={draft.salesPhone}
            note={draft.note}
            includeVat={draft.includeVat}
            items={draft.items}
            lang={lang}
          />
        </div>
      </div>

      {/* All Products Picker Modal */}
      {allPickerOpen &&
        createPortal(
          <div
            ref={allPickerDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('ค้นหาสินค้าทั้งหมด', 'Browse All Products')}
            onClick={() => setAllPickerOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-3xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 macos-toolbar border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <div className="flex items-center flex-wrap gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {t('เลือกสินค้าจากระบบ', 'Select Product from Catalog')}
                  </h3>
                  {draft.items.length > 0 && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#007AFF]/12 dark:bg-[#0A84FF]/22 text-[#007AFF] dark:text-[#409CFF] tabular-nums shrink-0">
                      {t(`ในใบนี้ ${draft.items.length} รายการ`, `${draft.items.length} selected`)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAllPickerOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="shrink-0 p-3 sm:p-3.5 bg-[#F5F5F7]/75 dark:bg-[#1E1E22]/75 border-b border-[var(--macos-hairline)] space-y-2">
                <input
                  type="text"
                  autoFocus
                  data-search-input="true"
                  value={allPickerQuery}
                  onChange={(e) => {
                    setAllPickerQuery(e.target.value);
                    setPickerActiveIdx(0);
                  }}
                  placeholder={t('พิมพ์ค้นหารหัส หรือรายละเอียดสินค้า...', 'Search by code or description...')}
                  className="w-full min-h-[40px] bg-[var(--macos-surface)] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-full px-4 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                />
                {pickerSelectionAlert && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#FF9500]/35 bg-[#FF9500]/[0.12] dark:bg-[#FF9F0A]/[0.18] px-3 py-1.5 text-xs text-[#9A4E00] dark:text-[#FFD60A]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706] dark:text-[#FF9F0A]" />
                      <span className="truncate font-medium">
                        <strong>{pickerSelectionAlert.code}</strong> ·{' '}
                        {t(pickerSelectionAlert.alert.messageTh, pickerSelectionAlert.alert.messageEn)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerSelectionAlert(null)}
                      className="shrink-0 p-1 rounded hover:bg-[#FF9500]/20 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch bg-[#F5F5F7]/50 dark:bg-[#161618]/45 divide-y divide-[var(--macos-hairline-subtle)] p-2">
                {pickerMatches.map((p, idx) => {
                  const isRecentlyPicked = Boolean(recentlyPickedIds[p.id]);
                  const inDraftCount = draftCountByCode.get(p.code) || 0;
                  const noteAlert = detectProductNoteAlert(p.note);
                  return (
                    <div
                      key={p.id}
                      ref={(el) => {
                        pickerItemRefs.current[idx] = el;
                      }}
                      onClick={() => handleAddProduct(p, { fromCatalogModal: true })}
                      className={`p-2.5 sm:p-3 flex items-center justify-between gap-2.5 sm:gap-3 rounded-xl transition-all duration-150 cursor-pointer ${
                        isRecentlyPicked
                          ? 'bg-[#34C759]/12 dark:bg-[#30D158]/16 ring-1 ring-inset ring-[#34C759]/60'
                          : pickerActiveIdx === idx
                            ? 'macos-row-selected'
                            : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-xs font-mono-nums font-bold text-[#007AFF] dark:text-[#0A84FF]">
                            {p.code} · {p.unit}
                          </span>
                          {noteAlert && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF9500]/15 dark:bg-[#FF9F0A]/22 border border-[#FF9500]/35 text-[#9A4E00] dark:text-[#FFD60A] text-[10.5px] font-semibold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {t(noteAlert.badgeTh, noteAlert.badgeEn)}
                            </span>
                          )}
                          {inDraftCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#34C759]/15 dark:bg-[#30D158]/20 text-[#248A3D] dark:text-[#30D158] text-[11px] font-semibold tabular-nums">
                              <Check className="w-3 h-3" />
                              {t(`ในใบนี้ x${inDraftCount}`, `In draft x${inDraftCount}`)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] break-words leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[11px] sm:text-xs text-[var(--macos-text-secondary)] tabular-nums break-words">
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
                        className={`min-h-[38px] min-w-[74px] sm:min-w-[88px] px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1 transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                          isRecentlyPicked
                            ? 'bg-[#34C759] dark:bg-[#30D158] text-white shadow-sm'
                            : 'bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white'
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
              <div className="macos-modal-footer flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-[var(--macos-text-secondary)] truncate min-w-0">
                  {t('คลิกเลือกสินค้าได้หลายรายการต่อเนื่อง', 'Click items to add continuously')}
                </span>
                <button
                  type="button"
                  onClick={() => setAllPickerOpen(false)}
                  className="macos-btn-primary shrink-0"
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
            ref={customDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('เพิ่มสินค้าเอง', 'Add Custom Item')}
          >
            <div className="macos-sheet w-full max-w-md overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 macos-toolbar border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
                  {t('เพิ่มสินค้าเอง (กำหนดเอง)', 'Add Custom Item')}
                </h3>
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveCustomItem} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="flex-1 min-h-0 p-4 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                    <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('รหัสสินค้า', 'Product Code')}
                      </label>
                      <input
                        type="text"
                        autoFocus
                        value={cCode}
                        onChange={(e) => setCCode(e.target.value)}
                        placeholder={t('เช่น 01-01-9999 (เว้นว่างได้)', 'e.g. 01-01-9999 (optional)')}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                      />
                    </div>
                    <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('รายละเอียดสินค้า *', 'Description *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={cName}
                        onChange={(e) => setCName(e.target.value)}
                        placeholder={t('ชื่อสินค้าหรือรายละเอียด', 'Product name or specification')}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] dark:placeholder:text-[#98989D] focus:outline-none"
                      />
                    </div>
                    <div className="px-3.5 py-2 bg-[#F2F2F7]/65 dark:bg-[#1E1E22]/55 text-xs text-[var(--macos-text-secondary)] break-words">
                      {t('หมวดหมู่อัตโนมัติ:', 'Auto-detected Category:')}{' '}
                      <strong className="text-[#007AFF] dark:text-[#0A84FF]">
                        {getCategoryLabel(detectCategoryCode(cCode, cName), lang).label}
                      </strong>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('บรรจุ/ลัง', 'Packing')}
                        </label>
                        <input
                          type="text"
                          value={cPkg}
                          onChange={(e) => setCPkg(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('หน่วยนับ *', 'Unit *')}
                        </label>
                        <input
                          type="text"
                          required
                          value={cUnit}
                          onChange={(e) => setCUnit(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('จำนวน *', 'Qty *')}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={cQty}
                          onChange={(e) => setCQty(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('ราคา *', 'Price *')}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={cPrice}
                          onChange={(e) => setCPrice(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('ส่วนลด', 'Discount')}
                        </label>
                        <input
                          type="text"
                          value={cDiscount}
                          onChange={(e) => setCDiscount(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('เงินสด (%)', 'Cash (%)')}
                        </label>
                        <input
                          type="text"
                          value={cCash}
                          onChange={(e) => setCCash(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                          {t('หมายเหตุ', 'Notes')}
                        </label>
                        <input
                          type="text"
                          value={cNote}
                          onChange={(e) => setCNote(e.target.value)}
                          className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="macos-modal-footer grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomModalOpen(false)}
                    className="macos-btn-secondary"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingCustom}
                    className="macos-btn-primary"
                  >
                    {savingCustom ? t('กำลังเพิ่ม...', 'Adding...') : t('เพิ่มรายการ', 'Add Item')}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* A4 Preview Modal */}
      {a4PreviewOpen &&
        createPortal(
          <div
            ref={a4PreviewDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/70 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('ตัวอย่างใบเสนอราคา', 'Quotation Preview')}
            onClick={() => setA4PreviewOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-4xl max-h-full flex flex-col overflow-hidden animate-modal-enter"
            >
              <div className="shrink-0 px-4 py-3 macos-toolbar border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0 flex-1">
                  {t(`ตัวอย่างใบเสนอราคา (${draft.quoteNumber})`, `Quotation Preview (${draft.quoteNumber})`)}
                </h3>
                <button
                  type="button"
                  onClick={() => setA4PreviewOpen(false)}
                  aria-label={t('ปิดตัวอย่างใบเสนอราคา', 'Close preview')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch bg-[#E5E5EA]/75 dark:bg-[#161618]/80 p-2.5 sm:p-5">
                <ResponsiveA4Preview>
                  <QuotationA4Sheet
                    quoteNumber={draft.quoteNumber}
                    date={draft.date}
                    customerId={draft.customerId}
                    customerName={draft.customerName}
                    customerBranch={draft.customerBranch}
                    customerAddress={draft.customerAddress}
                    customerTaxId={draft.customerTaxId}
                    customerContact={draft.customerContact}
                    customerShipping={draft.customerShipping}
                    validDays={draft.validDays}
                    paymentTerm={draft.paymentTerm}
                    salesContact={draft.salesContact}
                    salesPhone={draft.salesPhone}
                    note={draft.note}
                    includeVat={draft.includeVat}
                    items={draft.items}
                    lang={lang}
                  />
                </ResponsiveA4Preview>
              </div>
              <div className="macos-modal-footer flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setA4PreviewOpen(false)}
                  className="macos-btn-secondary flex-1 sm:flex-none"
                >
                  {t('ปิด', 'Close')}
                </button>
                <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
                  <button
                    type="button"
                    onClick={handleOpenExportModal}
                    className="macos-btn-secondary flex-1 sm:flex-none"
                  >
                    <FileImage className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('บันทึกรูปภาพ', 'Save Image')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="macos-btn-primary flex-1 sm:flex-none"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('พิมพ์ / PDF', 'Print / PDF')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {canUseSmartSearch &&
        customerHistoryModalOpen &&
        createPortal(
          <div
            ref={customerHistoryDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('ประวัติราคาเดิมของลูกค้า', 'Customer Price History')}
            onClick={() => setCustomerHistoryModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-2xl max-h-full flex flex-col overflow-hidden animate-modal-enter"
            >
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 macos-toolbar border-b border-[var(--macos-hairline)] flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm sm:text-base font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
                    <span className="truncate">{t('ประวัติราคาเดิมและใบเสนอราคาของลูกค้า', 'Customer Price History & Past Quotes')}</span>
                  </h3>
                  <p className="text-xs text-[var(--macos-text-secondary)] mt-0.5 break-words">
                    {draft.customerName} ({draft.customerId || '-'}) ·{' '}
                    {isFilteringCustomerHistory
                      ? t(
                          `พบ ${filteredCustomerHistory.totalMatchedItems} รายการ ใน ${filteredCustomerHistory.entries.length} ฉบับ (จากทั้งหมด ${pastQuotationsForCustomer.length} ฉบับ)`,
                          `Found ${filteredCustomerHistory.totalMatchedItems} items in ${filteredCustomerHistory.entries.length} of ${pastQuotationsForCustomer.length} quotes`
                        )
                      : t(
                          `พบ ${pastQuotationsForCustomer.length} ฉบับ`,
                          `Found ${pastQuotationsForCustomer.length} records`
                        )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerHistoryModalOpen(false)}
                  aria-label={t('ปิดประวัติราคาเดิม', 'Close customer price history')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {pastQuotationsForCustomer.length > 0 && (
                <div className="shrink-0 px-3.5 sm:px-5 py-2.5 bg-white/80 dark:bg-[#1C1C1E]/85 border-b border-[var(--macos-hairline)]">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={customerHistorySearch}
                      onChange={(e) => setCustomerHistorySearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (isImeComposingEvent(e)) return;
                        if (e.key === 'Escape' && customerHistorySearch) {
                          e.preventDefault();
                          e.stopPropagation();
                          setCustomerHistorySearch('');
                        }
                      }}
                      placeholder={t(
                        'ค้นหารหัสสินค้า, ชื่อสินค้า, เลขที่ใบ, วันที่, ราคา...',
                        'Search code, name, quote #, date, price...'
                      )}
                      aria-label={t('ค้นหาประวัติราคาเดิม', 'Search customer price history')}
                      className="w-full min-h-[40px] pl-10 pr-10 py-2 rounded-full text-sm bg-[#F2F2F7]/90 dark:bg-[#2C2C2E] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[var(--macos-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/35 focus:border-[#007AFF]/50 transition-colors"
                    />
                    {customerHistorySearch && (
                      <button
                        type="button"
                        onClick={() => setCustomerHistorySearch('')}
                        aria-label={t('ล้างคำค้นหา', 'Clear search')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div className="flex-1 min-h-0 p-3.5 sm:p-4 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 overflow-y-auto overflow-x-hidden scroll-touch space-y-3 sm:space-y-4">
                {pastQuotationsForCustomer.length === 0 ? (
                  <div className="py-8 text-center text-sm text-[var(--macos-text-secondary)]">
                    {t('ยังไม่มีประวัติใบเสนอราคาสำหรับลูกค้ารายนี้', 'No prior quotation history for this customer')}
                  </div>
                ) : filteredCustomerHistory.entries.length === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-sm text-[var(--macos-text-secondary)]">
                      {t(
                        `ไม่พบประวัติราคาที่ตรงกับ "${customerHistorySearch.trim()}"`,
                        `No price history matching "${customerHistorySearch.trim()}"`
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCustomerHistorySearch('')}
                      className="min-h-[34px] px-4 py-1.5 rounded-full text-xs font-semibold bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors cursor-pointer"
                    >
                      {t('ล้างคำค้นหา', 'Clear Search')}
                    </button>
                  </div>
                ) : (
                  filteredCustomerHistory.entries.map(({ quotation: q, matchedItems, matchedByHeader }) => (
                    <div
                      key={q.quoteNumber}
                      className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F2F2F7]/65 dark:bg-[#1E1E22]/55">
                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="font-mono-nums text-xs font-bold text-[#007AFF] dark:text-[#0A84FF]">
                            {q.quoteNumber}
                          </span>
                          <span className="text-xs text-[var(--macos-text-secondary)] tabular-nums">
                            ({q.date})
                          </span>
                          {isFilteringCustomerHistory && !matchedByHeader && matchedItems.length < q.items.length && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#64D2FF] tabular-nums">
                              {t(
                                `ตรง ${matchedItems.length}/${q.items.length}`,
                                `${matchedItems.length}/${q.items.length}`
                              )}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                            {formatPrice(q.grandTotal)} ฿
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateDraft((prev) => ({
                                ...prev,
                                items: q.items.map((it) => ({
                                  ...it,
                                  id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                                })),
                                validDays: q.validDays || prev.validDays,
                                paymentTerm: q.paymentTerm || prev.paymentTerm,
                                includeVat: q.includeVat,
                                note: q.note || prev.note,
                                internalNote: q.internalNote ?? prev.internalNote ?? '',
                              }));
                              setCustomerHistoryModalOpen(false);
                              onAlert(
                                t('นำเข้ารายการสำเร็จ', 'Items Loaded'),
                                t(`นำเข้ารายการสินค้า ${q.items.length} รายการจากใบเสนอราคา ${q.quoteNumber} พร้อมราคาและส่วนลดเดิมเรียบร้อยแล้ว`, `Imported items from quote ${q.quoteNumber}`),
                                'success'
                              );
                            }}
                            className="min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {t('คัดลอกทั้งใบนี้', 'Copy All Items')}
                          </button>
                        </div>
                      </div>
                      <div className="divide-y divide-[var(--macos-hairline-subtle)] text-xs">
                        {matchedItems.map((it, itemIdx) => (
                          <div
                            key={it.id || itemIdx}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 px-3.5 py-2.5 text-[#1D1D1F] dark:text-[#D1D1D6]"
                          >
                            <div className="min-w-0 flex-1 break-words leading-snug">
                              <span className="font-mono-nums text-[var(--macos-text-secondary)] mr-1.5">{it.code}</span>
                              <span>{it.name}</span>
                              <span className="text-[var(--macos-text-secondary)] ml-1 whitespace-nowrap">({it.qty} {it.unit})</span>
                            </div>
                            <div className="shrink-0 flex items-center justify-between sm:justify-end gap-2 font-mono-nums text-[11px]">
                              <span className="flex items-center gap-1.5 tabular-nums">
                                <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">฿{it.customPrice}</span>
                                {it.customDiscount && it.customDiscount !== '0%' && (
                                  <span className="text-emerald-600 dark:text-emerald-400">({it.customDiscount})</span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateDraft((prev) => ({
                                    ...prev,
                                    items: [
                                      ...prev.items,
                                      {
                                        ...it,
                                        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                                      },
                                    ],
                                  }));
                                  onAlert(
                                    t('เพิ่มรายการแล้ว', 'Item Added'),
                                    t(`เพิ่ม ${it.name} (฿${it.customPrice}) ลงในใบเสนอราคาปัจจุบัน`, `Added ${it.name}`),
                                    'info'
                                  );
                                }}
                                className="min-h-[30px] text-[11px] font-sans font-semibold px-3 py-0.5 rounded-full bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap transition-colors cursor-pointer"
                              >
                                + {t('เพิ่มชิ้นนี้', 'Add')}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="macos-modal-footer flex justify-end">
                <button
                  type="button"
                  onClick={() => setCustomerHistoryModalOpen(false)}
                  className="macos-btn-secondary w-full sm:w-auto"
                >
                  {t('ปิดหน้าต่าง', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <ItemPriceHistoryModal
        open={canUseSmartSearch && Boolean(priceHistoryTarget)}
        customerName={draft.customerName}
        itemCode={priceHistoryTarget?.code || ''}
        itemName={priceHistoryTarget?.name || ''}
        currentCatalogPrice={priceHistoryTarget?.basePrice ?? 0}
        entries={
          priceHistoryTarget
            ? pastItemHistoryMap.get(normalizeItemCodeKey(priceHistoryTarget.code)) || []
            : []
        }
        onClose={() => setPriceHistoryTarget(null)}
        onApplyEntry={(entry) => {
          if (!priceHistoryTarget) return;
          updateItem(priceHistoryTarget.itemId, {
            customPrice: entry.customPrice,
            customDiscount: entry.customDiscount,
            itemDiscVal: entry.itemDiscVal,
            statusMode: entry.statusMode,
            includeCash: entry.includeCash,
            cashPercent: entry.cashPercent,
          });
          onAlert(
            t('ใช้ราคาเดิมแล้ว', 'Applied Past Price'),
            t(
              `นำราคาจากใบ ${entry.quoteNumber}: ${formatPrice(entry.customPrice)} บาท (${entry.customDiscount || '0%'}) มาใช้แล้ว`,
              `Applied price from ${entry.quoteNumber}: ${formatPrice(entry.customPrice)} THB`
            ),
            'info'
          );
        }}
      />

      <SaveImageModal
        open={exportModalOpen}
        defaultFilename={buildQuotationExportTitle(draft.quoteNumber, draft.customerName, 'QT')}
        exportElementRef={exportRef}
        onClose={() => setExportModalOpen(false)}
        onAlert={onAlert}
      />

      {/* [PROMO_HINT_START] */}
      {promoConfirm?.open &&
        createPortal(
          <div
            className="print:hidden fixed inset-0 z-[70] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-confirm-title"
          >
            <div className="macos-sheet w-full max-w-sm max-h-full flex flex-col overflow-hidden animate-modal-enter">
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#007AFF]/[0.12] dark:bg-[#0A84FF]/[0.18] text-[#007AFF] dark:text-[#0A84FF] flex items-center justify-center mx-auto">
                  <Tag className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3
                    id="promo-confirm-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[var(--macos-text)] break-words"
                  >
                    {promoConfirm.mode === 'unitBaht'
                      ? t('แทนที่ราคาที่กรอกเอง?', 'Replace Manual Price?')
                      : t('แทนที่ส่วนลดที่กรอกเอง?', 'Replace Manual Discount?')}
                  </h3>
                  <p className="text-sm text-[var(--macos-text-secondary)] leading-relaxed break-words">
                    {t(
                      `รายการ "${promoConfirm.itemName}" มี${promoConfirm.currentSummaryTh}อยู่ ต้องการเปลี่ยนเป็น ${promoConfirm.targetSummaryTh} หรือไม่?`,
                      `Item "${promoConfirm.itemName}" already has ${promoConfirm.currentSummaryEn}. Replace with ${promoConfirm.targetSummaryEn}?`
                    )}
                  </p>
                </div>
              </div>
              <div className="macos-modal-footer grid grid-cols-2 sm:flex sm:items-center sm:justify-center gap-2.5">
                <button
                  ref={promoCancelBtnRef}
                  type="button"
                  onClick={() => setPromoConfirm(null)}
                  className="macos-btn-secondary sm:min-w-[104px]"
                >
                  {t('ยกเลิก', 'Cancel')}
                </button>
                <button
                  ref={promoConfirmBtnRef}
                  type="button"
                  onClick={() => {
                    const target = promoConfirm;
                    setPromoConfirm(null);
                    if (!target) return;
                    const itemObj = draft.items.find((it) => it.id === target.itemId);
                    if (itemObj) applyPromoDiscountNow(itemObj, target.rule, target.baseTierRule);
                  }}
                  className="macos-btn-primary sm:min-w-[104px]"
                >
                  {t('ยืนยัน', 'Confirm')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* [PROMO_HINT_START] */}
      {savePackConfirm?.open &&
        createPortal(
          <div
            className="print:hidden fixed inset-0 z-[70] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-pack-confirm-title"
          >
            <div className="macos-sheet w-full max-w-md max-h-full flex flex-col overflow-hidden animate-modal-enter">
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#FF9500]/[0.14] dark:bg-[#FF9F0A]/[0.20] text-[#B25000] dark:text-[#FF9F0A] flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3
                    id="save-pack-confirm-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[var(--macos-text)] break-words"
                  >
                    {t('พบรายการจำนวนไม่ตรงเงื่อนไขแพ็ก', 'Pack Quantity Mismatch')}
                  </h3>
                  <p className="text-sm text-[var(--macos-text-secondary)] leading-relaxed break-words">
                    {t(
                      'มีรายการที่จำนวนยังไม่เต็มแพ็กตามหมายเหตุ (ระบบไม่ได้แก้ไขจำนวนให้อัตโนมัติ) ต้องการบันทึกต่อหรือไม่?',
                      'Some items do not match required pack multiples (quantities were kept as-is). Save anyway?'
                    )}
                  </p>
                </div>
                <ul className="text-left text-xs rounded-xl border border-[#FF9500]/25 bg-[#FF9500]/[0.06] dark:bg-[#FF9F0A]/[0.10] divide-y divide-[#FF9500]/15 px-3 py-1.5 max-h-40 overflow-y-auto">
                  {savePackConfirm.mismatches.map((m) => (
                    <li key={m.item.id} className="py-1.5 text-[var(--macos-text)] break-words">
                      <span className="font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                        {m.item.code}
                      </span>{' '}
                      <span className="font-medium">{m.item.name}</span>:{' '}
                      <span className="text-[#B25000] dark:text-[#FF9F0A] font-semibold">
                        {t(
                          `จำนวน ${formatPromoNumCompact(m.item.qty)} (${m.rule.badgeTh})`,
                          `Qty ${formatPromoNumCompact(m.item.qty)} (${m.rule.badgeEn})`
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="macos-modal-footer grid grid-cols-2 sm:flex sm:items-center sm:justify-center gap-2.5">
                <button
                  ref={savePackCancelBtnRef}
                  type="button"
                  onClick={() => setSavePackConfirm(null)}
                  className="macos-btn-secondary sm:min-w-[116px]"
                >
                  {t('กลับไปแก้ไข', 'Back to Edit')}
                </button>
                <button
                  ref={savePackConfirmBtnRef}
                  type="button"
                  onClick={() => {
                    setSavePackConfirm(null);
                    void executeSaveQuotation();
                  }}
                  className="macos-btn-primary sm:min-w-[116px]"
                >
                  {t('ยืนยันบันทึก', 'Save Anyway')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* [PROMO_HINT_END] */}
    </div>
  );
};
