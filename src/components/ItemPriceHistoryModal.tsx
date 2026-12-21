import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import type { CustomerItemPriceHistoryEntry } from '../shared/quotationHistoryHelpers';
import { formatPrice, formatQty } from '../shared/quotationMath';

interface ItemPriceHistoryModalProps {
  open: boolean;
  customerName: string;
  itemCode: string;
  itemName: string;
  currentCatalogPrice: number;
  entries: CustomerItemPriceHistoryEntry[];
  onClose: () => void;
  onApplyEntry: (entry: CustomerItemPriceHistoryEntry) => void;
}

export const ItemPriceHistoryModal: React.FC<ItemPriceHistoryModalProps> = ({
  open,
  customerName,
  itemCode,
  itemName,
  currentCatalogPrice,
  entries,
  onClose,
  onApplyEntry,
}) => {
  const { t } = useLanguage();

  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogRef.current && !isTopmostDialog(dialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (shouldTriggerDialogEnter(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (entries.length > 0) {
          onApplyEntry(entries[0]);
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, entries, onApplyEntry]);

  if (!open) return null;

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 dark:bg-black/65 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t(`ประวัติราคา ${itemCode}`, `Price history for ${itemCode}`)}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#2C2C2E] border border-black/[0.07] dark:border-white/[0.08] rounded-2xl w-full max-w-lg max-h-full flex flex-col overflow-hidden shadow-2xl animate-modal-enter"
      >
        <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-black/[0.07] dark:border-white/[0.08] flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">{t('ประวัติราคาที่เคยเสนอ', 'Past Quoted Prices')}</span>
            </h3>
            <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5 break-words">
              <span className="font-mono-nums font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                {itemCode}
              </span>{' '}
              {itemName} · {customerName}
            </p>
            <p className="text-[11px] text-[#86868B] dark:text-[#98989D] mt-0.5 tabular-nums">
              {t('ราคาปัจจุบันในระบบ:', 'Current catalog price:')}{' '}
              <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                {formatPrice(currentCatalogPrice)} {t('บาท', 'THB')}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดประวัติราคา', 'Close price history')}
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#86868B] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-3.5 sm:p-4 overflow-y-auto overflow-x-hidden scroll-touch space-y-2.5">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#86868B]">
              {t('ยังไม่มีประวัติราคาสำหรับสินค้านี้', 'No prior price history for this item')}
            </div>
          ) : (
            entries.map((entry, idx) => {
              const priceDiffers =
                Math.abs(entry.customPrice - currentCatalogPrice) > 0.009;
              return (
                <div
                  key={`${entry.quoteNumber}-${idx}`}
                  className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    idx === 0
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                      : 'border-black/[0.07] dark:border-white/[0.08] bg-[#F5F5F7]/70 dark:bg-[#2C2C2E]/55'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-nums font-bold text-[#0071E3] dark:text-[#0A84FF]">
                        {entry.quoteNumber}
                      </span>
                      <span className="text-[#86868B] dark:text-[#98989D]">
                        ({entry.date})
                      </span>
                      {idx === 0 && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200">
                          {t('ล่าสุด', 'Latest')}
                        </span>
                      )}
                    </div>
                    <div className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold flex flex-wrap items-center gap-x-2">
                      <span>
                        {formatPrice(entry.customPrice)} {t('บาท', 'THB')}
                      </span>
                      {priceDiffers && (
                        <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          ({entry.customPrice < currentCatalogPrice
                            ? t('ต่ำกว่าระบบ', 'Below catalog')
                            : t('สูงกว่าระบบ', 'Above catalog')})
                        </span>
                      )}
                      <span className="font-normal text-[#86868B] dark:text-[#98989D]">
                        · {formatQty(entry.qty)} {entry.unit}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D] flex flex-wrap gap-x-2">
                      <span>
                        {t('ส่วนลด', 'Disc')} {entry.customDiscount || '0%'}
                      </span>
                      {entry.itemDiscVal > 0 && (
                        <span>
                          · {t('ลดเพิ่ม', 'Extra')} {entry.itemDiscVal}%
                        </span>
                      )}
                      {entry.includeCash && (
                        <span>
                          · {t('เงินสด', 'Cash')} {entry.cashPercent}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyEntry(entry);
                      onClose();
                    }}
                    className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white whitespace-nowrap"
                  >
                    {t('ใช้ราคานี้', 'Use this price')}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
