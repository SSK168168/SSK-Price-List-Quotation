import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Eye,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { SwipeableRow } from './SwipeableRow';
import { buildCategoryCards, matchesCategoryCard } from '../shared/categoryRules';
import { getCategoryLabel } from '../shared/i18n';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import {
  detectCategoryCode,
  formatPrice,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
} from '../shared/quotationMath';
import type { CategoryRuleItem, Product, UserRole } from '../shared/types';
import { useBackHandler } from '../hooks/useBackHandler';

interface ProductsPageProps {
  products: Product[];
  categoryRules?: CategoryRuleItem[];
  selectedProductIds: Set<string>;
  isEditingQuotation: boolean;
  editingQuoteNumber: string | null;
  userRole: UserRole;
  initialCategoryFilter?: string;
  onToggleSelect: (product: Product, checked: boolean) => void;
  onCreateProduct: (data: Partial<Product>) => Promise<void>;
  onUpdateProduct: (id: string, data: Partial<Product>) => Promise<void>;
  onDeleteProduct: (product: Product) => void;
  onOpenQuotationPage: () => void;
}

const ROWS_PER_PAGE = 25;

export const ProductsPage: React.FC<ProductsPageProps> = ({
  products,
  categoryRules = [],
  selectedProductIds,
  isEditingQuotation,
  editingQuoteNumber,
  userRole,
  initialCategoryFilter = '',
  onToggleSelect,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onOpenQuotationPage,
}) => {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);

  useEffect(() => {
    if (initialCategoryFilter !== undefined) {
      setCategoryFilter(initialCategoryFilter);
    }
  }, [initialCategoryFilter]);

  const [currentPage, setCurrentPage] = useState(1);

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  useBackHandler(Boolean(detailProduct), () => setDetailProduct(null));
  useBackHandler(formOpen, () => setFormOpen(false));

  const [fCode, setFCode] = useState('');
  const [fName, setFName] = useState('');
  const [fPkg, setFPkg] = useState('-');
  const [fUnit, setFUnit] = useState('ชิ้น');
  const [fPrice, setFPrice] = useState('');
  const [fDiscount, setFDiscount] = useState('0%');
  const [fCash, setFCash] = useState('3%');
  const [fNote, setFNote] = useState('-');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const formDialogRef = useRef<HTMLDivElement | null>(null);
  const canManage = userRole === 'Super Admin' || userRole === 'Admin';

  const categoryCards = useMemo(
    () => buildCategoryCards(categoryRules, products, lang),
    [categoryRules, products, lang]
  );

  const activeCategoryCard = useMemo(
    () => (categoryFilter ? categoryCards.find((c) => c.key === categoryFilter) ?? null : null),
    [categoryCards, categoryFilter]
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredProducts = useMemo(() => {
    const kw = deferredSearchQuery.toLowerCase().trim();
    return products.filter((p) => {
      const matchCat = !categoryFilter
        ? true
        : activeCategoryCard
          ? matchesCategoryCard(p, activeCategoryCard)
          : p.category === categoryFilter;
      const matchKw =
        !kw ||
        p.code.toLowerCase().includes(kw) ||
        p.name.toLowerCase().includes(kw) ||
        p.note.toLowerCase().includes(kw);
      return matchCat && matchKw;
    });
  }, [products, categoryFilter, activeCategoryCard, deferredSearchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ROWS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = filteredProducts.slice(
    (safePage - 1) * ROWS_PER_PAGE,
    safePage * ROWS_PER_PAGE
  );

  useEffect(() => {
    if (!detailProduct && !formOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (shouldHandleEscapeKey(e)) {
        if (formOpen && isTopmostDialog(formDialogRef.current)) {
          e.preventDefault();
          e.stopPropagation();
          setFormOpen(false);
        } else if (detailProduct && isTopmostDialog(detailDialogRef.current)) {
          e.preventDefault();
          e.stopPropagation();
          setDetailProduct(null);
        }
      } else if (detailProduct && !formOpen && shouldTriggerDialogEnter(e) && isTopmostDialog(detailDialogRef.current)) {
        e.preventDefault();
        e.stopPropagation();
        setDetailProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [detailProduct, formOpen]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const openAddForm = () => {
    setEditingProduct(null);
    setFCode('');
    setFName('');
    setFPkg('-');
    setFUnit('ชิ้น');
    setFPrice('');
    setFDiscount('0%');
    setFCash('3%');
    setFNote('-');
    setFormOpen(true);
  };

  const openEditForm = (p: Product) => {
    setEditingProduct(p);
    setFCode(p.code);
    setFName(p.name);
    setFPkg(p.pkg || '-');
    setFUnit(p.unit || 'ชิ้น');
    setFPrice(String(p.price));
    setFDiscount(p.discount);
    setFCash(p.cashPercent);
    setFNote(p.note || '-');
    setFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fCode.trim() || !fName.trim()) return;
    setSaving(true);
    try {
      const payload: Partial<Product> = {
        code: fCode.trim(),
        name: fName.trim(),
        pkg: fPkg.trim() || '-',
        unit: fUnit.trim() || 'ชิ้น',
        price: parseFloat(fPrice) || 0,
        discount: normalizeDiscountColumn(fDiscount),
        cashPercent: normalizeCashPercentColumn(fCash),
        note: fNote.trim() || '-',
        category: editingProduct?.category || detectCategoryCode(fCode, fName),
      };
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, payload);
      } else {
        await onCreateProduct(payload);
      }
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const previewCategory = getCategoryLabel(
    editingProduct?.category || detectCategoryCode(fCode, fName),
    lang
  );

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Page Action Header */}
      <div className="shrink-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
            {t('รายการสินค้า', 'Product Catalog')}
          </h2>
          <p className="text-[11px] sm:text-sm text-[var(--macos-text-secondary)] tabular-nums">
            {t(
              `ทั้งหมด ${products.length.toLocaleString('en-US')} รายการ`,
              `${products.length.toLocaleString('en-US')} items total`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {selectedProductIds.size > 0 && !isEditingQuotation && (
            <button
              type="button"
              onClick={onOpenQuotationPage}
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold bg-[#FF9500] hover:bg-[#E08600] dark:bg-[#FF9F0A] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-colors whitespace-nowrap"
            >
              {t(
                `เสนอราคา (${selectedProductIds.size})`,
                `Quote (${selectedProductIds.size})`
              )}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openAddForm}
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('เพิ่มสินค้า', 'Add Product')}</span>
            </button>
          )}
        </div>
      </div>

      {isEditingQuotation && (
        <div className="shrink-0 px-4 py-2.5 macos-inset-group text-xs text-[#1D1D1F] dark:text-[#F5F5F7] flex flex-wrap items-center justify-between gap-2">
          <span>
            {t('กำลังแก้ไขใบเสนอราคาเลขที่', 'Editing Quotation')}{' '}
            <strong className="font-mono-nums">{editingQuoteNumber}</strong> ·{' '}
            {t(
              'การเลือกสินค้าจากตารางหลักถูกปิดชั่วคราวเพื่อป้องกันการซิงค์ทับ',
              'Catalog selection is temporarily locked to prevent overwriting items.'
            )}
          </span>
          <button
            type="button"
            onClick={onOpenQuotationPage}
            className="font-semibold text-[#007AFF] dark:text-[#0A84FF] underline hover:no-underline"
          >
            {t('กลับไปหน้าแก้ไขใบเสนอราคา', 'Return to Quotation Editor')}
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="shrink-0 macos-panel p-2.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 sm:gap-3">
          <div className="lg:col-span-6 min-w-0">
            <label
              htmlFor="product-search-input"
              className="hidden sm:block text-xs font-semibold text-[var(--macos-text-secondary)] mb-1"
            >
              {t('ค้นหาสินค้า', 'Search Products')}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                id="product-search-input"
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
                  'พิมพ์รหัสสินค้า, ชื่อสินค้า หรือหมายเหตุ...',
                  'Search by product code, name, or remarks...'
                )}
                className="w-full min-h-[40px] sm:min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] pl-9 pr-9 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.10] transition-colors"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0">
            <label
              htmlFor="product-category-select"
              className="hidden sm:block text-xs font-semibold text-[var(--macos-text-secondary)] mb-1"
            >
              {t('ประเภทสินค้า', 'Category')}
            </label>
            <select
              id="product-category-select"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full min-h-[40px] sm:min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] pl-3 pr-8 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
            >
              <option value="">
                {t('ทุกประเภทสินค้า', 'All Categories')} ({products.length.toLocaleString('en-US')})
              </option>
              {categoryCards.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name} ({c.count.toLocaleString('en-US')})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Product Table (Desktop & Tablet) / Card List (Mobile) */}
      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center px-4 space-y-3">
            <PackageOpen className="w-10 h-10 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
              {t('ไม่พบรายการสินค้าที่ตรงกับเงื่อนไข', 'No matching products found')}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F2F2F7]/95 dark:bg-[#1E1E22]/95 backdrop-blur-md border-b border-[var(--macos-hairline)] text-xs font-semibold text-[#1D1D1F] dark:text-[#D1D1D6]">
                    <th className="p-3.5 w-12 text-center">{t('เลือก', 'Select')}</th>
                    <th className="p-3.5 whitespace-nowrap">{t('รหัสสินค้า', 'Code')}</th>
                    <th className="p-3.5">{t('ชื่อสินค้า', 'Product Name')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('บรรจุ/ลัง', 'Pack/Carton')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('หน่วยนับ', 'Unit')}</th>
                    <th className="p-3.5 text-right whitespace-nowrap">{t('ราคา', 'Price')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('ส่วนลด', 'Discount')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('เงินสด', 'Cash')}</th>
                    <th className="p-3.5">{t('หมายเหตุ', 'Remarks')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)] text-sm">
                  {pageItems.map((p, rowIdx) => {
                    const isSelected = !isEditingQuotation && selectedProductIds.has(p.id);
                    return (
                      <tr
                        key={p.id}
                        ref={(el) => {
                          rowRefs.current[rowIdx] = el;
                        }}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (isImeComposingEvent(e)) return;
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (rowIdx < pageItems.length - 1) {
                              focusRow(rowIdx + 1);
                            }
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (rowIdx === 0) {
                              searchInputRef.current?.focus();
                            } else {
                              focusRow(rowIdx - 1);
                            }
                          } else if (e.key === 'ArrowLeft') {
                            if (safePage > 1) {
                              e.preventDefault();
                              setCurrentPage((prev) => Math.max(1, prev - 1));
                              requestAnimationFrame(() => focusRow(0));
                            }
                          } else if (e.key === 'ArrowRight') {
                            if (safePage < totalPages) {
                              e.preventDefault();
                              setCurrentPage((prev) => Math.min(totalPages, prev + 1));
                              requestAnimationFrame(() => focusRow(0));
                            }
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!isEditingQuotation) {
                              onToggleSelect(p, !isSelected);
                            } else {
                              setDetailProduct(p);
                            }
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            searchInputRef.current?.focus();
                          }
                        }}
                        onClick={() => setDetailProduct(p)}
                        className={`cursor-pointer transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.06] focus:outline-none focus-visible:bg-[#007AFF]/[0.06] dark:focus-visible:bg-[#0A84FF]/[0.14] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#007AFF] dark:focus-visible:ring-[#0A84FF] ${
                          isSelected ? 'bg-[#FF9500]/[0.08] dark:bg-[#FF9F0A]/[0.14]' : ''
                        }`}
                      >
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSelect(p, !isSelected);
                            }}
                            aria-label={t(
                              `เลือก ${p.name} เข้าใบเสนอราคา`,
                              `Select ${p.name} for quotation`
                            )}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-[9px] text-[#FF9500] dark:text-[#FF9F0A] hover:bg-[#FF9500]/12 dark:hover:bg-[#FF9F0A]/18"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5" />
                            ) : (
                              <Square className="w-5 h-5 text-[var(--macos-text-secondary)]" />
                            )}
                          </button>
                        </td>
                        <td className="p-3 font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="p-3 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {p.name}
                        </td>
                        <td className="p-3 text-center text-[var(--macos-text-secondary)] whitespace-nowrap tabular-nums">
                          {p.pkg}
                        </td>
                        <td className="p-3 text-center text-[var(--macos-text-secondary)] whitespace-nowrap">
                          {p.unit}
                        </td>
                        <td className="p-3 text-right font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums whitespace-nowrap">
                          {formatPrice(p.price)}
                        </td>
                        <td className="p-3 text-center text-xs font-semibold text-amber-700 dark:text-[#FF9F0A] whitespace-nowrap tabular-nums">
                          {p.discount}
                        </td>
                        <td className="p-3 text-center text-xs font-semibold text-[#1D1D1F]/85 dark:text-[#D1D1D6] whitespace-nowrap tabular-nums">
                          {p.cashPercent}
                        </td>
                        <td className="p-3 text-xs text-[var(--macos-text-secondary)] max-w-[180px] truncate">
                          {p.note}
                        </td>
                        <td className="p-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailProduct(p);
                              }}
                              aria-label={t(`ดูรายละเอียด ${p.name}`, `View ${p.name} details`)}
                              className="p-2 rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditForm(p);
                                  }}
                                  aria-label={t(`แก้ไข ${p.name}`, `Edit ${p.name}`)}
                                  className="p-2 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/[0.08] dark:hover:bg-[#0A84FF]/15"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteProduct(p);
                                  }}
                                  aria-label={t(`ลบ ${p.name}`, `Delete ${p.name}`)}
                                  className="p-2 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.08] dark:hover:bg-[#FF453A]/15"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (swipe-to-reveal actions only; tap card to open details) */}
            <div className="md:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]">
              {pageItems.map((p) => {
                const isSelected = !isEditingQuotation && selectedProductIds.has(p.id);
                return (
                  <SwipeableRow
                    key={p.id}
                    actions={[
                      {
                        label: t('ดู', 'View'),
                        icon: <Eye className="w-4 h-4" />,
                        tone: 'neutral',
                        onClick: () => setDetailProduct(p),
                      },
                      ...(canManage
                        ? [
                            {
                              label: t('แก้ไข', 'Edit'),
                              icon: <Pencil className="w-4 h-4" />,
                              tone: 'primary' as const,
                              onClick: () => openEditForm(p),
                            },
                            {
                              label: t('ลบ', 'Delete'),
                              icon: <Trash2 className="w-4 h-4" />,
                              tone: 'danger' as const,
                              onClick: () => onDeleteProduct(p),
                            },
                          ]
                        : []),
                    ]}
                  >
                    <div
                      onClick={() => setDetailProduct(p)}
                      className={`cursor-pointer p-3 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.05] ${
                        isSelected
                          ? 'bg-[#FF9500]/[0.08] dark:bg-[#FF9F0A]/[0.14]'
                          : 'bg-[var(--macos-surface)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSelect(p, !isSelected);
                          }}
                          aria-label={t(
                            `เลือก ${p.name} เข้าใบเสนอราคา`,
                            `Select ${p.name} for quotation`
                          )}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[10px] text-[#FF9500] dark:text-[#FF9F0A] shrink-0 active:scale-[0.94] transition-transform"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-5 h-5 animate-pop-check" />
                          ) : (
                            <Square className="w-5 h-5 text-[var(--macos-text-secondary)]" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                              {p.code}
                            </span>
                            <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums shrink-0">
                              {formatPrice(p.price)} ฿
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5 break-words">
                            {p.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[var(--macos-text-secondary)] tabular-nums">
                            <span>{t('หน่วย:', 'Unit:')} {p.unit}</span>
                            {p.pkg && p.pkg !== '-' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{t('บรรจุ:', 'Pack:')} {p.pkg}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{t('ส่วนลด:', 'Disc:')} {p.discount}</span>
                            <span aria-hidden="true">·</span>
                            <span>{t('เงินสด:', 'Cash:')} {p.cashPercent}</span>
                          </div>
                          {p.note && p.note !== '-' && (
                            <p className="text-xs text-[#FF3B30] dark:text-[#FF453A] mt-1 break-words">
                              {t('หมายเหตุ:', 'Remarks:')} {p.note}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </SwipeableRow>
                );
              })}
            </div>
          </>
        )}

        {/* Pagination */}
        <div className="shrink-0 px-3 sm:px-4 py-2 sm:py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)] flex flex-col sm:flex-row items-center justify-between gap-1.5 sm:gap-2 text-xs text-[var(--macos-text-secondary)]">
          <span className="tabular-nums">
            {t('แสดง', 'Showing')}{' '}
            {filteredProducts.length === 0
              ? 0
              : ((safePage - 1) * ROWS_PER_PAGE + 1).toLocaleString('en-US')}{' '}
            - {Math.min(safePage * ROWS_PER_PAGE, filteredProducts.length).toLocaleString('en-US')}{' '}
            {t('จากทั้งหมด', 'of')} {filteredProducts.length.toLocaleString('en-US')}{' '}
            {t('รายการ', 'items')}
          </span>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-[40px] inline-flex items-center justify-center gap-1 px-4 py-1.5 rounded-full border border-[var(--macos-hairline)] bg-white dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{t('ก่อนหน้า', 'Prev')}</span>
              </button>
              <span className="px-2 font-semibold tabular-nums whitespace-nowrap text-[#1D1D1F] dark:text-[#F5F5F7]">
                {t('หน้า', 'Page')} {safePage.toLocaleString('en-US')} /{' '}
                {totalPages.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[40px] inline-flex items-center justify-center gap-1 px-4 py-1.5 rounded-full border border-[var(--macos-hairline)] bg-white dark:bg-[#323236] text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-40 transition-colors"
              >
                <span>{t('ถัดไป', 'Next')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Product Detail Modal */}
      {detailProduct &&
        createPortal(
          <div
            ref={detailDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดสินค้า', 'Product Details')}
            onClick={() => setDetailProduct(null)}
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
                  onClick={() => setDetailProduct(null)}
                  aria-label={t('ปิดรายละเอียดสินค้า', 'Close product details')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-3.5 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45">
                <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] text-xs sm:text-sm overflow-hidden">
                  {[
                    { label: t('รหัสสินค้า', 'Product Code'), val: detailProduct.code, mono: true },
                    { label: t('ชื่อสินค้า', 'Product Name'), val: detailProduct.name, mono: false },
                    {
                      label: t('ประเภทสินค้า', 'Category'),
                      val: getCategoryLabel(detailProduct.category, lang).label,
                      mono: false,
                    },
                    { label: t('บรรจุ/ลัง', 'Pack/Carton'), val: detailProduct.pkg, mono: true },
                    { label: t('หน่วยนับ', 'Unit'), val: detailProduct.unit, mono: false },
                    {
                      label: t('ราคาต่อหน่วย', 'Unit Price'),
                      val: `${formatPrice(detailProduct.price)} ${t('บาท', 'THB')}`,
                      mono: true,
                    },
                    { label: t('ส่วนลด', 'Discount'), val: detailProduct.discount, mono: true },
                    { label: t('ส่วนลดเงินสด', 'Cash Discount'), val: detailProduct.cashPercent, mono: true },
                    { label: t('หมายเหตุ', 'Remarks'), val: detailProduct.note, mono: false },
                  ].map((f) => (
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
              <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)] flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors"
                >
                  {t('ปิดหน้าต่าง', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add / Edit Product Modal */}
      {formOpen &&
        createPortal(
          <div
            ref={formDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={
              editingProduct
                ? t('แก้ไขรายการสินค้า', 'Edit Product')
                : t('เพิ่มรายการสินค้า', 'Add Product')
            }
          >
            <div className="macos-sheet w-full max-w-lg overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
                  {editingProduct
                    ? t('แก้ไขรายการสินค้า', 'Edit Product')
                    : t('เพิ่มรายการสินค้า', 'Add Product')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิดฟอร์มสินค้า', 'Close product form')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={handleSaveForm}
                className="flex flex-col flex-1 min-h-0 overflow-hidden"
              >
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-3.5 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 space-y-3">
                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-code"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('รหัสสินค้า', 'Product Code')}
                        </label>
                        <input
                          id="prod-form-code"
                          type="text"
                          required
                          autoFocus
                          value={fCode}
                          onChange={(e) => setFCode(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] font-mono-nums focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-unit"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('หน่วยนับ', 'Unit')}
                        </label>
                        <input
                          id="prod-form-unit"
                          type="text"
                          required
                          value={fUnit}
                          onChange={(e) => setFUnit(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 min-w-0">
                      <label
                        htmlFor="prod-form-name"
                        className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                      >
                        {t('ชื่อสินค้า', 'Product Name')}
                      </label>
                      <input
                        id="prod-form-name"
                        type="text"
                        required
                        value={fName}
                        onChange={(e) => setFName(e.target.value)}
                        className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>

                    <div className="px-3.5 py-2 bg-black/[0.02] dark:bg-white/[0.03] text-[11px] sm:text-xs text-[var(--macos-text-secondary)] break-words">
                      {t('หมวดหมู่จัดให้อัตโนมัติ:', 'Auto-assigned category:')}{' '}
                      <strong className="text-[#007AFF] dark:text-[#0A84FF]">
                        {previewCategory.label} ({previewCategory.description})
                      </strong>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-pkg"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('บรรจุ/ลัง', 'Pack/Carton')}
                        </label>
                        <input
                          id="prod-form-pkg"
                          type="text"
                          value={fPkg}
                          onChange={(e) => setFPkg(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-price"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('ราคา', 'Unit Price')}
                        </label>
                        <input
                          id="prod-form-price"
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={fPrice}
                          onChange={(e) => setFPrice(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-discount"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('ส่วนลด (ข้อความ/%)', 'Discount')}
                        </label>
                        <input
                          id="prod-form-discount"
                          type="text"
                          value={fDiscount}
                          onChange={(e) => setFDiscount(e.target.value)}
                          placeholder={t('เช่น net, -, 10%', 'e.g. net, -, 10%')}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label
                          htmlFor="prod-form-cash"
                          className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                        >
                          {t('เงินสด (%)', 'Cash Discount (%)')}
                        </label>
                        <input
                          id="prod-form-cash"
                          type="text"
                          value={fCash}
                          onChange={(e) => setFCash(e.target.value)}
                          placeholder={t('เช่น 3%', 'e.g. 3%')}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 min-w-0">
                      <label
                        htmlFor="prod-form-note"
                        className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                      >
                        {t('หมายเหตุ', 'Remarks')}
                      </label>
                      <input
                        id="prod-form-note"
                        type="text"
                        value={fNote}
                        onChange={(e) => setFNote(e.target.value)}
                        className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
                <div className="shrink-0 grid grid-cols-2 sm:flex sm:justify-end gap-2 px-4 sm:px-5 py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)]">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] disabled:opacity-50 transition-colors"
                  >
                    {saving ? t('กำลังบันทึก...', 'Saving...') : t('บันทึก', 'Save')}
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
