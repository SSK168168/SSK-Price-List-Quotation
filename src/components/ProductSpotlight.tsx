import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  hasOtherOpenDialog,
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldHandleProductSpotlightShortcut,
} from '../shared/keyboardNav';
import { formatPrice } from '../shared/quotationMath';
import { searchProductsForSpotlight } from '../shared/smartSearch';
import type { Product, UserRole } from '../shared/types';
import { ProductDetailModal } from './ProductDetailModal';

interface ProductSpotlightProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  userRole?: UserRole | string | null;
}

const MAX_RESULTS = 20;

export const ProductSpotlight: React.FC<ProductSpotlightProps> = ({
  open,
  onOpenChange,
  products,
  userRole,
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [viewportBox, setViewportBox] = useState<{ top: number; height: number } | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const prevDetailRef = useRef<Product | null>(null);

  const deferredQuery = useDeferredValue(query);

  const results = useMemo(
    () =>
      searchProductsForSpotlight(products, deferredQuery, {
        limit: MAX_RESULTS,
        userRole,
      }),
    [products, deferredQuery, userRole]
  );

  const safeActiveIdx = results.length === 0 ? -1 : Math.min(activeIdx, results.length - 1);

  const closeSpotlight = () => {
    setDetailProduct(null);
    onOpenChange(false);
  };

  // Save/restore focus across Spotlight open/close lifecycle
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && !dialogRef.current?.contains(active)) {
        previousFocusRef.current = active;
      }
      setQuery('');
      setActiveIdx(0);
      setDetailProduct(null);
      const raf = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      wasOpenRef.current = true;
      return () => cancelAnimationFrame(raf);
    }
    if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      setDetailProduct(null);
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && document.body.contains(target)) {
        requestAnimationFrame(() => {
          target.focus();
        });
      }
    }
  }, [open]);

  // When detail modal closes back to Spotlight, return focus to the Spotlight input
  useEffect(() => {
    if (prevDetailRef.current && !detailProduct && open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
    prevDetailRef.current = detailProduct;
  }, [detailProduct, open]);

  // Track visualViewport so mobile/iPad on-screen keyboard never covers Spotlight results
  useEffect(() => {
    if (!open) {
      setViewportBox(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setViewportBox({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.max(240, Math.round(vv.height)),
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [open]);

  // Scroll highlighted result into view on ArrowUp/ArrowDown
  useEffect(() => {
    if (!open || safeActiveIdx < 0) return;
    itemRefs.current[safeActiveIdx]?.scrollIntoView({ block: 'nearest' });
  }, [open, safeActiveIdx]);

  // Hardware/gesture back button closes Spotlight when detail modal is not open
  useBackHandler(open && !detailProduct, () => onOpenChange(false));

  // Global shortcut: Ctrl+Space (primary) or '/' (secondary outside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;

      if (shouldHandleProductSpotlightShortcut(e)) {
        if (!open) {
          // Do not open if another modal dialog is already open
          if (hasOtherOpenDialog([], document)) return;
          e.preventDefault();
          e.stopPropagation();
          onOpenChange(true);
        } else {
          // Toggle closed when repeating the shortcut on Spotlight itself
          if (detailProduct) {
            e.preventDefault();
            e.stopPropagation();
            closeSpotlight();
            return;
          }
          if (!isTopmostDialog(dialogRef.current)) return;
          e.preventDefault();
          e.stopPropagation();
          closeSpotlight();
        }
        return;
      }

      // Esc handling: when detailProduct is open, ProductDetailModal handles 1st Esc
      if (open && !detailProduct && shouldHandleEscapeKey(e) && isTopmostDialog(dialogRef.current)) {
        e.preventDefault();
        e.stopPropagation();
        closeSpotlight();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, detailProduct, onOpenChange]);

  const handleOpenDetail = (product: Product) => {
    setDetailProduct(product);
  };

  return (
    <>
      {open &&
        createPortal(
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('ค้นหาสินค้า', 'Search Products')}
            onClick={closeSpotlight}
            style={
              viewportBox
                ? { top: `${viewportBox.top}px`, height: `${viewportBox.height}px` }
                : undefined
            }
            className="fixed inset-x-0 top-0 h-dvh z-[80] flex items-start justify-center pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-[min(12vh,6rem)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/32 dark:bg-black/55 backdrop-blur-md print:hidden animate-backdrop-enter"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-xl max-h-full sm:max-h-[min(76dvh,560px)] flex flex-col overflow-hidden animate-modal-enter"
            >
              {/* Search bar */}
              <div className="shrink-0 flex items-center gap-2.5 px-4 py-2.5 sm:py-3 border-b border-[var(--macos-hairline)] macos-toolbar">
                <Search className="w-4 h-4 text-[var(--macos-text-secondary)] shrink-0" />
                <input
                  ref={inputRef}
                  data-spotlight-input="true"
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveIdx((prev) =>
                        results.length === 0 ? 0 : (prev + 1) % results.length
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveIdx((prev) =>
                        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
                      );
                    } else if (e.key === 'Enter' && safeActiveIdx >= 0 && results[safeActiveIdx]) {
                      e.preventDefault();
                      handleOpenDetail(results[safeActiveIdx]);
                    }
                  }}
                  placeholder={t(
                    'ค้นหารหัสสินค้า หรือชื่อสินค้า...',
                    'Search by product code or name...'
                  )}
                  aria-label={t('ช่องค้นหาสินค้า', 'Product search input')}
                  className="flex-1 min-w-0 bg-transparent border-0 text-base sm:text-sm text-[var(--macos-text)] placeholder:text-[var(--macos-text-secondary)] focus:outline-none focus:!shadow-none focus-visible:!shadow-none focus-visible:!outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setActiveIdx(0);
                      inputRef.current?.focus();
                    }}
                    aria-label={t('ล้างคำค้นหา', 'Clear search')}
                    className="macos-modal-close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeSpotlight}
                  aria-label={t('ปิดหน้าต่างค้นหาสินค้า', 'Close product search')}
                  className="macos-modal-close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Results */}
              <div
                role="listbox"
                aria-label={t('ผลการค้นหาสินค้า', 'Product search results')}
                className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch overscroll-contain p-2 space-y-0.5"
              >
                {results.length === 0 ? (
                  <div className="py-12 px-4 text-center text-sm text-[var(--macos-text-secondary)]">
                    {t('ไม่พบสินค้าที่ค้นหา', 'ไม่พบสินค้าที่ค้นหา')}
                  </div>
                ) : (
                  results.map((product, idx) => {
                    const isActive = idx === safeActiveIdx;
                    return (
                      <button
                        key={product.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => handleOpenDetail(product)}
                        className={`w-full min-h-[48px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--macos-accent)] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                            : 'text-[var(--macos-text)] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-xs font-semibold tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-white/95'
                                  : 'text-[var(--macos-accent)]'
                              }`}
                            >
                              {product.code}
                            </span>
                            <span
                              className={`text-[11px] shrink-0 px-1.5 py-0.5 rounded-md ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-black/[0.05] dark:bg-white/[0.09] text-[var(--macos-text-secondary)]'
                              }`}
                            >
                              {product.unit}
                            </span>
                          </div>
                          <div
                            className={`text-[13px] font-medium truncate mt-0.5 ${
                              isActive ? 'text-white' : 'text-[var(--macos-text)]'
                            }`}
                          >
                            {product.name}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div
                            className={`text-sm font-semibold ${
                              isActive ? 'text-white' : 'text-[var(--macos-text)]'
                            }`}
                          >
                            {formatPrice(product.price)}
                          </div>
                          <div
                            className={`text-[10.5px] ${
                              isActive
                                ? 'text-white/80'
                                : 'text-[var(--macos-text-secondary)]'
                            }`}
                          >
                            {t('บาท', 'THB')}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="macos-modal-footer flex items-center justify-between gap-2">
                <div className="hidden sm:flex items-center gap-2 text-[11px] text-[var(--macos-text-secondary)] min-w-0 truncate">
                  <span>
                    {t(
                      '↑↓ เลือก · Enter ดูรายละเอียด · Esc ปิด · Ctrl+Space หรือ / เปิด/ปิด',
                      '↑↓ Select · Enter Details · Esc Close · Ctrl+Space or / Toggle'
                    )}
                  </span>
                </div>
                <div className="sm:hidden text-[11px] text-[var(--macos-text-secondary)] tabular-nums">
                  {t(`แสดง ${results.length} รายการ`, `${results.length} results`)}
                </div>
                <button
                  type="button"
                  onClick={closeSpotlight}
                  className="macos-btn-secondary shrink-0"
                >
                  {t('ปิด', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Exact same Product Detail modal as ProductsPage eye button */}
      <ProductDetailModal
        product={open ? detailProduct : null}
        onClose={() => setDetailProduct(null)}
        zIndexClass="z-[90]"
        allowEnterToClose={false}
      />
    </>
  );
};
