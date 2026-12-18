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
import { isImeComposingEvent } from '../shared/keyboardNav';
import {
  detectCategoryCode,
  formatPrice,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
} from '../shared/quotationMath';
import type { CategoryRuleItem, Product, UserRole } from '../shared/types';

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
      if (document.querySelector('[aria-labelledby="dialog-title"]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (formOpen) setFormOpen(false);
        else if (detailProduct) setDetailProduct(null);
      } else if (e.key === 'Enter' && detailProduct && !formOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'A') {
          e.preventDefault();
          setDetailProduct(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
    <div className="space-y-4 md:space-y-0 md:flex md:flex-col md:gap-4 md:flex-1 md:min-h-0">
      {/* Page Action Header */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('รายการสินค้า', 'Product Catalog')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t(
              `ทั้งหมด ${products.length.toLocaleString('en-US')} รายการ`,
              `${products.length.toLocaleString('en-US')} items total`
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          {selectedProductIds.size > 0 && !isEditingQuotation && (
            <button
              type="button"
              onClick={onOpenQuotationPage}
              className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors"
            >
              {t(
                `ไปหน้าใบเสนอราคา (${selectedProductIds.size})`,
                `Go to Quotation (${selectedProductIds.size})`
              )}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openAddForm}
              className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('เพิ่มสินค้า', 'Add Product')}</span>
            </button>
          )}
        </div>
      </div>

      {isEditingQuotation && (
        <div className="shrink-0 px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-[#111A29] border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {t('กำลังแก้ไขใบเสนอราคาเลขที่', 'Editing Quotation')}{' '}
            <strong>{editingQuoteNumber}</strong> ·{' '}
            {t(
              'การเลือกสินค้าจากตารางหลักถูกปิดชั่วคราวเพื่อป้องกันการซิงค์ทับ',
              'Catalog selection is temporarily locked to prevent overwriting items.'
            )}
          </span>
          <button
            type="button"
            onClick={onOpenQuotationPage}
            className="font-semibold text-[#16325C] dark:text-sky-400 underline hover:no-underline"
          >
            {t('กลับไปหน้าแก้ไขใบเสนอราคา', 'Return to Quotation Editor')}
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="shrink-0 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6">
            <label
              htmlFor="product-search-input"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t('ค้นหาสินค้า', 'Search Products')}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                id="product-search-input"
                type="text"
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
                className="w-full min-h-[44px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-10 pr-4 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#16325C] dark:focus:border-sky-500"
              />
            </div>
          </div>

          <div className="lg:col-span-6">
            <label
              htmlFor="product-category-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5"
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
              className="w-full min-h-[44px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-3.5 pr-8 py-2 text-base sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#16325C] dark:focus:border-sky-500"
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
      <div className="md:flex-1 md:min-h-[260px] md:flex md:flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="py-16 text-center px-4 space-y-3">
            <PackageOpen className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {t('ไม่พบรายการสินค้าที่ตรงกับเงื่อนไข', 'No matching products found')}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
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
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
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
                        className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 focus:outline-none focus-visible:bg-sky-50/70 dark:focus-visible:bg-sky-950/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400 ${
                          isSelected ? 'bg-amber-50/70 dark:bg-amber-950/25' : ''
                        }`}
                      >
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => onToggleSelect(p, !isSelected)}
                            aria-label={t(
                              `เลือก ${p.name} เข้าใบเสนอราคา`,
                              `Select ${p.name} for quotation`
                            )}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="p-3 font-mono-nums text-xs font-semibold text-[#16325C] dark:text-sky-400 whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="p-3 font-medium text-slate-900 dark:text-slate-100">
                          {p.name}
                        </td>
                        <td className="p-3 text-center text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {p.pkg}
                        </td>
                        <td className="p-3 text-center text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {p.unit}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatPrice(p.price)}
                        </td>
                        <td className="p-3 text-center text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap tabular-nums">
                          {p.discount}
                        </td>
                        <td className="p-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                          {p.cashPercent}
                        </td>
                        <td className="p-3 text-xs text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                          {p.note}
                        </td>
                        <td className="p-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailProduct(p)}
                              aria-label={t(`ดูรายละเอียด ${p.name}`, `View ${p.name} details`)}
                              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(p)}
                                  aria-label={t(`แก้ไข ${p.name}`, `Edit ${p.name}`)}
                                  className="p-2 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteProduct(p)}
                                  aria-label={t(`ลบ ${p.name}`, `Delete ${p.name}`)}
                                  className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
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
                      className={`p-3.5 transition-colors ${
                        isSelected
                          ? 'bg-amber-50/70 dark:bg-amber-950/25'
                          : 'bg-white dark:bg-[#111A29]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleSelect(p, !isSelected)}
                          aria-label={t(
                            `เลือก ${p.name} เข้าใบเสนอราคา`,
                            `Select ${p.name} for quotation`
                          )}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-amber-600 dark:text-amber-400 shrink-0 active:scale-[0.94] transition-transform"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-5 h-5 animate-pop-check" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-400" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400">
                              {p.code}
                            </span>
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatPrice(p.price)} ฿
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 break-words">
                            {p.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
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
                            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1 break-words">
                              {t('หมายเหตุ:', 'Remarks:')} {p.note}
                            </p>
                          )}
                          <div className="flex items-center gap-2 mt-3">
                            <button
                              type="button"
                              onClick={() => setDetailProduct(p)}
                              className="flex-1 min-h-[42px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                            >
                              {t('รายละเอียด', 'Details')}
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(p)}
                                  className="flex-1 min-h-[42px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300"
                                >
                                  {t('แก้ไข', 'Edit')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteProduct(p)}
                                  className="min-h-[42px] min-w-[56px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                >
                                  {t('ลบ', 'Delete')}
                                </button>
                              </>
                            )}
                          </div>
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
        <div className="shrink-0 px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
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
                className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{t('ก่อนหน้า', 'Prev')}</span>
              </button>
              <span className="px-2 font-semibold tabular-nums whitespace-nowrap">
                {t('หน้า', 'Page')} {safePage.toLocaleString('en-US')} /{' '}
                {totalPages.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2.5 sm:p-3"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดสินค้า', 'Product Details')}
          >
            <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[95dvh] animate-modal-enter">
              <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('รายละเอียดสินค้า', 'Product Details')}
                </h3>
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  aria-label={t('ปิดรายละเอียดสินค้า', 'Close product details')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-3 sm:p-5 grid grid-cols-2 gap-2 sm:gap-2.5 text-xs sm:text-sm">
                {[
                  { label: t('รหัสสินค้า', 'Product Code'), val: detailProduct.code, full: false },
                  {
                    label: t('ประเภทสินค้า', 'Category'),
                    val: getCategoryLabel(detailProduct.category, lang).label,
                    full: false,
                  },
                  { label: t('ชื่อสินค้า', 'Product Name'), val: detailProduct.name, full: true },
                  { label: t('บรรจุ/ลัง', 'Pack/Carton'), val: detailProduct.pkg, full: false },
                  { label: t('หน่วยนับ', 'Unit'), val: detailProduct.unit, full: false },
                  {
                    label: t('ราคาต่อหน่วย', 'Unit Price'),
                    val: `${formatPrice(detailProduct.price)} ${t('บาท', 'THB')}`,
                    full: false,
                  },
                  { label: t('ส่วนลด', 'Discount'), val: detailProduct.discount, full: false },
                  { label: t('ส่วนลดเงินสด', 'Cash Discount'), val: detailProduct.cashPercent, full: false },
                  { label: t('หมายเหตุ', 'Remarks'), val: detailProduct.note, full: false },
                ].map((f) => (
                  <div
                    key={f.label}
                    className={`bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 rounded-lg p-2 sm:p-2.5 ${
                      f.full ? 'col-span-2' : ''
                    }`}
                  >
                    <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {f.label}
                    </div>
                    <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5 break-words leading-snug">
                      {f.val}
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex justify-end safe-bottom">
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2.5 sm:p-3"
            role="dialog"
            aria-modal="true"
            aria-label={
              editingProduct
                ? t('แก้ไขรายการสินค้า', 'Edit Product')
                : t('เพิ่มรายการสินค้า', 'Add Product')
            }
          >
            <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[95dvh] animate-modal-enter">
              <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingProduct
                    ? t('แก้ไขรายการสินค้า', 'Edit Product')
                    : t('เพิ่มรายการสินค้า', 'Add Product')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิดฟอร์มสินค้า', 'Close product form')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form
                onSubmit={handleSaveForm}
                className="p-3 sm:p-5 space-y-2.5 sm:space-y-3"
              >
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div>
                    <label
                      htmlFor="prod-form-code"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('รหัสสินค้า', 'Product Code')}
                    </label>
                    <input
                      id="prod-form-code"
                      type="text"
                      required
                      value={fCode}
                      onChange={(e) => setFCode(e.target.value)}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prod-form-unit"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('หน่วยนับ', 'Unit')}
                    </label>
                    <input
                      id="prod-form-unit"
                      type="text"
                      required
                      value={fUnit}
                      onChange={(e) => setFUnit(e.target.value)}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="col-span-2">
                    <label
                      htmlFor="prod-form-name"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('ชื่อสินค้า', 'Product Name')}
                    </label>
                    <input
                      id="prod-form-name"
                      type="text"
                      required
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="col-span-2">
                    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t('หมวดหมู่จัดให้อัตโนมัติ:', 'Auto-assigned category:')}{' '}
                      <strong className="text-[#16325C] dark:text-sky-400">
                        {previewCategory.label} ({previewCategory.description})
                      </strong>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="prod-form-pkg"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('บรรจุ/ลัง', 'Pack/Carton')}
                    </label>
                    <input
                      id="prod-form-pkg"
                      type="text"
                      value={fPkg}
                      onChange={(e) => setFPkg(e.target.value)}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prod-form-price"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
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
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prod-form-discount"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('ส่วนลด (ข้อความ/%)', 'Discount')}
                    </label>
                    <input
                      id="prod-form-discount"
                      type="text"
                      value={fDiscount}
                      onChange={(e) => setFDiscount(e.target.value)}
                      placeholder={t('เช่น net, -, 10%', 'e.g. net, -, 10%')}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prod-form-cash"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('เงินสด (%)', 'Cash Discount (%)')}
                    </label>
                    <input
                      id="prod-form-cash"
                      type="text"
                      value={fCash}
                      onChange={(e) => setFCash(e.target.value)}
                      placeholder={t('เช่น 3%', 'e.g. 3%')}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="col-span-2">
                    <label
                      htmlFor="prod-form-note"
                      className="block text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400 mb-0.5 sm:mb-1"
                    >
                      {t('หมายเหตุ', 'Remarks')}
                    </label>
                    <input
                      id="prod-form-note"
                      type="text"
                      value={fNote}
                      onChange={(e) => setFNote(e.target.value)}
                      className="w-full min-h-[38px] sm:min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg sm:rounded-xl px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800 safe-bottom">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[40px] sm:min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[40px] sm:min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white disabled:opacity-50"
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
