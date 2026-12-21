import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, PackagePlus, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getTodayIsoDate } from '../shared/backorderUtils';
import {
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import type { SelectedCopyItem } from '../shared/quotationHistoryHelpers';
import {
  calculateQuotationLine,
  formatPrice,
  formatQty,
  parseQtyValue,
} from '../shared/quotationMath';
import type { QuotationRecord } from '../shared/types';

export type QuoteCopyMode = 'duplicate' | 'backorder';

interface QuoteCopySelectModalProps {
  open: boolean;
  mode: QuoteCopyMode;
  record: QuotationRecord | null;
  onClose: () => void;
  onConfirm: (
    record: QuotationRecord,
    selectedItems: SelectedCopyItem[],
    meta: { poNumber: string; date: string }
  ) => void;
}

export const QuoteCopySelectModal: React.FC<QuoteCopySelectModalProps> = ({
  open,
  mode,
  record,
  onClose,
  onConfirm,
}) => {
  const { t } = useLanguage();
  const [selectedMap, setSelectedMap] = useState<Record<number, boolean>>({});
  const [qtyMap, setQtyMap] = useState<Record<number, string>>({});
  const [poNumber, setPoNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(() => getTodayIsoDate());

  useEffect(() => {
    if (!open || !record) return;
    const nextSelected: Record<number, boolean> = {};
    const nextQty: Record<number, string> = {};
    (record.items || []).forEach((it, idx) => {
      nextSelected[idx] = true;
      nextQty[idx] = String(it.qty ?? 1);
    });
    setSelectedMap(nextSelected);
    setQtyMap(nextQty);
    setPoNumber('');
    setDeliveryDate(getTodayIsoDate());
  }, [open, record, mode]);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const items = record?.items || [];

  const selectedEntries = useMemo<SelectedCopyItem[]>(() => {
    const out: SelectedCopyItem[] = [];
    items.forEach((item, idx) => {
      if (!selectedMap[idx]) return;
      const parsedQty = parseQtyValue(qtyMap[idx] ?? item.qty);
      out.push({
        item,
        qty: parsedQty > 0 ? parsedQty : item.qty,
      });
    });
    return out;
  }, [items, selectedMap, qtyMap]);

  useEffect(() => {
    if (!open || !record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogRef.current && !isTopmostDialog(dialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (shouldTriggerDialogEnter(e) && selectedEntries.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        onConfirm(record, selectedEntries, {
          poNumber: poNumber.trim(),
          date: deliveryDate || getTodayIsoDate(),
        });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, record, onClose, onConfirm, selectedEntries, poNumber, deliveryDate]);

  const estimatedTotal = useMemo(() => {
    return selectedEntries.reduce((sum, entry) => {
      const calc = calculateQuotationLine({ ...entry.item, qty: entry.qty });
      return sum + calc.lineTotal;
    }, 0);
  }, [selectedEntries]);

  if (!open || !record) return null;

  const isBackorder = mode === 'backorder';
  const allSelected = items.length > 0 && selectedEntries.length === items.length;

  const toggleAll = (checked: boolean) => {
    const next: Record<number, boolean> = {};
    items.forEach((_, idx) => {
      next[idx] = checked;
    });
    setSelectedMap(next);
  };

  const handleConfirm = () => {
    if (selectedEntries.length === 0) return;
    onConfirm(record, selectedEntries, {
      poNumber: poNumber.trim(),
      date: deliveryDate || getTodayIsoDate(),
    });
  };

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={
        isBackorder
          ? t('เลือกรายการเพื่อแปลงเป็นค้างส่ง', 'Select items to convert to backorder')
          : t('เลือกรายการเพื่อคัดลอกใบเสนอราคา', 'Select items to duplicate quotation')
      }
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="macos-sheet w-full max-w-2xl max-h-full flex flex-col overflow-hidden animate-modal-enter"
      >
        <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              {isBackorder ? (
                <PackagePlus className="w-4 h-4 text-[#FF9500] dark:text-[#FF9F0A] shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
              )}
              <span className="truncate">
                {isBackorder
                  ? t('แปลงเป็นรายการค้างส่ง', 'Convert to Backorder')
                  : t('คัดลอกใบเสนอราคาใหม่', 'Duplicate Quotation')}
              </span>
            </h3>
            <p className="text-xs text-[var(--macos-text-secondary)] mt-0.5 break-words">
              {t('จากใบ', 'From')}{' '}
              <span className="font-mono-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {record.quoteNumber}
              </span>{' '}
              · {record.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดหน้าต่างเลือกรายการ', 'Close selection dialog')}
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isBackorder && (
          <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#FF9500]/[0.07] dark:bg-[#FF9F0A]/[0.12] border-b border-[var(--macos-hairline-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label
                htmlFor="copy-bo-po"
                className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
              >
                {t('เลขที่ PO (ไม่บังคับ)', 'PO Number (optional)')}
              </label>
              <input
                id="copy-bo-po"
                type="text"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                placeholder={t('เช่น PO-691201', 'e.g. PO-691201')}
                className="w-full min-h-[38px] bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-3 py-1.5 text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
              />
            </div>
            <div className="min-w-0">
              <label
                htmlFor="copy-bo-date"
                className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
              >
                {t('วันที่กำหนดส่ง', 'Delivery Date')}
              </label>
              <input
                id="copy-bo-date"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full min-h-[38px] bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-3 py-1.5 text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
              />
            </div>
          </div>
        )}

        <div className="shrink-0 px-4 sm:px-5 py-2.5 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/75 border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
            {t(
              `เลือก ${selectedEntries.length} / ${items.length} รายการ`,
              `${selectedEntries.length} / ${items.length} selected`
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleAll(true)}
              disabled={allSelected || items.length === 0}
              className="px-3 py-1 rounded-full font-semibold bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors"
            >
              {t('เลือกทั้งหมด', 'Select All')}
            </button>
            <button
              type="button"
              onClick={() => toggleAll(false)}
              disabled={selectedEntries.length === 0}
              className="px-3 py-1 rounded-full font-semibold bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors"
            >
              {t('ยกเลิกทั้งหมด', 'Clear All')}
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch divide-y divide-[var(--macos-hairline-subtle)]">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--macos-text-secondary)]">
              {t('ไม่มีรายการสินค้าในใบเสนอราคานี้', 'No line items in this quotation')}
            </div>
          ) : (
            items.map((item, idx) => {
              const checked = Boolean(selectedMap[idx]);
              const qtyVal = qtyMap[idx] ?? String(item.qty);
              const numericQty = parseQtyValue(qtyVal);
              const lineCalc = calculateQuotationLine({
                ...item,
                qty: numericQty > 0 ? numericQty : item.qty,
              });
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 transition-colors ${
                    checked
                      ? 'bg-[#007AFF]/[0.04] dark:bg-[#0A84FF]/[0.10]'
                      : 'bg-[var(--macos-surface)] opacity-65'
                  }`}
                >
                  <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedMap((prev) => ({ ...prev, [idx]: e.target.checked }))
                      }
                      aria-label={t(`เลือกรายการ ${item.name}`, `Select ${item.name}`)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#007AFF] dark:accent-[#0A84FF] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                          {item.code}
                        </span>
                        <span className="text-xs sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                          {item.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span>
                          {t('ราคา', 'Price')} {formatPrice(item.customPrice)} ฿
                        </span>
                        {item.customDiscount && item.customDiscount !== '0%' && (
                          <span>
                            {t('ลด', 'Disc')} {item.customDiscount}
                          </span>
                        )}
                        {item.itemDiscVal > 0 && (
                          <span>
                            {t('ลดเพิ่ม', 'Extra')} {item.itemDiscVal}%
                          </span>
                        )}
                        {item.includeCash && (
                          <span>
                            {t('เงินสด', 'Cash')} {item.cashPercent}
                          </span>
                        )}
                        <span>
                          ({t('เดิม', 'Orig')} {formatQty(item.qty)} {item.unit})
                        </span>
                      </div>
                    </div>
                  </label>

                  <div className="flex items-center justify-between sm:justify-end gap-3 pl-7 sm:pl-0 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`copy-qty-${idx}`}
                        className="text-[11px] text-[var(--macos-text-secondary)]"
                      >
                        {t('จำนวน', 'Qty')}
                      </label>
                      <input
                        id={`copy-qty-${idx}`}
                        type="number"
                        step="0.01"
                        min="0.01"
                        disabled={!checked}
                        value={qtyVal}
                        onChange={(e) =>
                          setQtyMap((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                        className="w-20 min-h-[36px] text-center bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[9px] px-2 py-1 text-xs font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-50"
                      />
                      <span className="text-[11px] text-[var(--macos-text-secondary)] min-w-[28px]">
                        {item.unit}
                      </span>
                    </div>
                    <div className="text-right min-w-[78px] text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                      {formatPrice(lineCalc.lineTotal)} ฿
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-[var(--macos-text-secondary)] tabular-nums">
            {t('ยอดรวมก่อน VAT ของรายการที่เลือก:', 'Selected subtotal:')}{' '}
            <strong className="text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
              {formatPrice(estimatedTotal)} ฿
            </strong>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors"
            >
              {t('ยกเลิก', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedEntries.length === 0}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-white disabled:opacity-45 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] whitespace-nowrap ${
                isBackorder
                  ? 'bg-[#FF9500] hover:bg-[#E08600] dark:bg-[#FF9F0A]'
                  : 'bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF]'
              }`}
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isBackorder
                  ? t(`สร้างค้างส่ง (${selectedEntries.length})`, `Create Backorder (${selectedEntries.length})`)
                  : t(`คัดลอก (${selectedEntries.length})`, `Duplicate (${selectedEntries.length})`)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
