import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import { getCategoryLabel } from '../shared/i18n';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { formatPrice } from '../shared/quotationMath';
import type { Product } from '../shared/types';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  zIndexClass?: string;
  allowEnterToClose?: boolean;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  zIndexClass = 'z-50',
  allowEnterToClose = true,
}) => {
  const { lang, t } = useLanguage();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackHandler(Boolean(product), () => onCloseRef.current());

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (!isTopmostDialog(dialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (allowEnterToClose && shouldTriggerDialogEnter(e)) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [product, allowEnterToClose]);

  if (!product) return null;

  const fields = [
    { label: t('รหัสสินค้า', 'Product Code'), val: product.code, mono: true },
    { label: t('ชื่อสินค้า', 'Product Name'), val: product.name, mono: false },
    {
      label: t('ประเภทสินค้า', 'Category'),
      val: getCategoryLabel(product.category, lang).label,
      mono: false,
    },
    { label: t('บรรจุ/ลัง', 'Pack/Carton'), val: product.pkg, mono: true },
    { label: t('หน่วยนับ', 'Unit'), val: product.unit, mono: false },
    {
      label: t('ราคาต่อหน่วย', 'Unit Price'),
      val: `${formatPrice(product.price)} ${t('บาท', 'THB')}`,
      mono: true,
    },
    { label: t('ส่วนลด', 'Discount'), val: product.discount, mono: true },
    { label: t('ส่วนลดเงินสด', 'Cash Discount'), val: product.cashPercent, mono: true },
    { label: t('หมายเหตุ', 'Remarks'), val: product.note, mono: false },
  ];

  return createPortal(
    <div
      ref={dialogRef}
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4`}
      role="dialog"
      aria-modal="true"
      aria-label={t('รายละเอียดสินค้า', 'Product Details')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="macos-sheet w-full max-w-lg overflow-hidden flex flex-col max-h-full animate-modal-enter"
      >
        <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
            {t('รายละเอียดสินค้า', 'Product Details')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดรายละเอียดสินค้า', 'Close product details')}
            className="macos-modal-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-3.5 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45">
          <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] text-xs sm:text-sm overflow-hidden">
            {fields.map((f) => (
              <div
                key={f.label}
                className="px-3.5 py-2.5 flex items-baseline justify-between gap-4"
              >
                <span className="text-[11px] sm:text-xs font-medium text-[var(--macos-text-secondary)] shrink-0">
                  {f.label}
                </span>
                <span
                  className={`text-right font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] break-words leading-snug ${
                    f.mono ? 'tabular-nums' : ''
                  }`}
                >
                  {f.val}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="macos-modal-footer flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="macos-btn-secondary w-full sm:w-auto"
          >
            {t('ปิดหน้าต่าง', 'Close')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
