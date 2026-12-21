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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t(`ประวัติราคา ${itemCode}`, `Price history for ${itemCode}`)}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="macos-sheet w-full max-w-lg max-h-full flex flex-col overflow-hidden animate-modal-enter"
      >
        <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FF9500] dark:text-[#FF9F0A] shrink-0" />
              <span className="truncate">{t('ประวัติราคาที่เคยเสนอ', 'Past Quoted Prices')}</span>
            </h3>
            <p className="text-xs text-[var(--macos-text-secondary)] mt-0.5 break-words">
              <span className="font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                {itemCode}
              </span>{' '}
              {itemName} · {customerName}
            </p>
            <p className="text-[11px] text-[var(--macos-text-secondary)] mt-0.5 tabular-nums">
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
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-3.5 sm:p-4 overflow-y-auto overflow-x-hidden scroll-touch bg-[#F5F5F7]/55 dark:bg-[#161618]/45">
          {entries.length === 0 ? (
            <div className="py-8 text-center text-sm text-[var(--macos-text-secondary)]">
              {t('ยังไม่มีประวัติราคาสำหรับสินค้านี้', 'No prior price history for this item')}
            </div>
          ) : (
            <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
              {entries.map((entry, idx) => {
                const priceDiffers =
                  Math.abs(entry.customPrice - currentCatalogPrice) > 0.009;
                return (
                  <div
                    key={`${entry.quoteNumber}-${idx}`}
                    className={`px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      idx === 0
                        ? 'bg-[#FF9500]/[0.07] dark:bg-[#FF9F0A]/[0.12]'
                        : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-nums font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                          {entry.quoteNumber}
                        </span>
                        <span className="text-[var(--macos-text-secondary)] tabular-nums">
                          ({entry.date})
                        </span>
                        {idx === 0 && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FF9500]/18 dark:bg-[#FF9F0A]/25 text-amber-800 dark:text-amber-200">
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
                        <span className="font-normal text-[var(--macos-text-secondary)]">
                          · {formatQty(entry.qty)} {entry.unit}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--macos-text-secondary)] flex flex-wrap gap-x-2 tabular-nums">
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
                      className="shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] whitespace-nowrap"
                    >
                      {t('ใช้ราคานี้', 'Use this price')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
