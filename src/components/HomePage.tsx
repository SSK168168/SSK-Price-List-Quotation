import React, { useMemo } from 'react';
import {
  ArrowRight,
  ClipboardList,
  FileText,
  FolderKanban,
  Package,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { CategoryIcon } from './CategoryIcon';
import { buildCategoryCards } from '../shared/categoryRules';
import { getCategoryVisualTheme } from '../shared/categoryVisuals';
import type { BackorderRecord, CategoryRuleItem, PageId, Product, UserRole } from '../shared/types';

interface HomePageProps {
  products: Product[];
  backorders: BackorderRecord[];
  categoryRules: CategoryRuleItem[];
  customersCount: number;
  quotationsCount: number;
  userRole: UserRole;
  onNavigate: (page: PageId) => void;
  onSelectCategory: (categoryKey: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  products,
  backorders,
  categoryRules,
  customersCount,
  onNavigate,
  onSelectCategory,
}) => {
  const { lang, t } = useLanguage();

  const totalProducts = products.length;
  const categoryCards = useMemo(
    () => buildCategoryCards(categoryRules, products, lang),
    [categoryRules, products, lang]
  );

  const activeCategoriesCount = categoryCards.length;
  const totalBackorders = backorders.length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto scroll-touch space-y-6 md:space-y-8 animate-data-reveal pb-6 pr-0.5 w-full max-w-full overflow-x-hidden">
      {/* Section 1: KPI Summary Cards (Fully responsive: 1 col on mobile, 3 cols on tablet/PC) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Total Products */}
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-3 min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              {t('จำนวนรายการสินค้าทั้งหมด', 'Total Products')}
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {totalProducts.toLocaleString('en-US')}{' '}
              <span className="text-xs font-normal text-slate-500">
                {t('รายการ', 'items')}
              </span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#16325C]/10 dark:bg-sky-500/15 text-[#16325C] dark:text-sky-400 flex items-center justify-center shrink-0">
            <Package className="w-6 h-6" />
          </div>
        </button>

        {/* Card 2: Categories Count */}
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-3 min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              {t('แยกประเภทสินค้า', 'Product Categories')}
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {activeCategoriesCount}{' '}
              <span className="text-xs font-normal text-slate-500">
                {t('ประเภท', 'categories')}
              </span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <FolderKanban className="w-6 h-6" />
          </div>
        </button>

        {/* Card 3: Backorders */}
        <button
          type="button"
          onClick={() => onNavigate('backorder-records')}
          className="w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-3 min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('ยอดรายการค้างส่ง', 'Backorder Records')}
              </span>
              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                · {t('รอดำเนินการ', 'Pending')}
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {totalBackorders}{' '}
              <span className="text-xs font-normal text-slate-500">
                {t('รายการ', 'items')}
              </span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Truck className="w-6 h-6" />
          </div>
        </button>
      </div>

      {/* Section 2: Product Type Cards (Auto-responsive grid matching mockup) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#16325C] dark:text-sky-400 shrink-0" />
            <span>{t('ประเภทสินค้าหลัก', 'Main Product Categories')}</span>
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('คลิกการ์ดเพื่อกรองสินค้าทันที', 'Click card to filter products instantly')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {categoryCards.map((cat) => {
            const theme = getCategoryVisualTheme(cat.name, cat.codes);

            return (
              <button
                key={cat.key}
                type="button"
                data-visual-key={theme.visualKey}
                onClick={() => onSelectCategory(cat.key)}
                className="w-full h-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group flex flex-col justify-between space-y-4 min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-12 h-12 rounded-2xl ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border}`}>
                    <CategoryIcon visualKey={theme.visualKey} className="w-6 h-6" />
                  </div>
                  <div className="text-right min-w-0">
                    <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none block">
                      {cat.count.toLocaleString('en-US')}
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {t('รายการ', 'items')}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#16325C] dark:group-hover:text-sky-400 transition-colors leading-snug break-words">
                    {cat.name}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {cat.description}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-[#16325C] dark:text-sky-400">
                  <span className="truncate">{t('ดูรายการสินค้า', 'View products')}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 3: Analytics & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Horizontal Bar Chart (8 cols on PC) */}
        <div className="lg:col-span-8 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 min-w-0">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('สัดส่วนจำนวนสินค้าแยกตามประเภท', 'Product Distribution by Category')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('สัดส่วนเปอร์เซ็นต์เทียบกับจำนวนสินค้าทั้งหมด', 'Percentage share against total catalog')}
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            {categoryCards.map((cat) => {
              const pct = totalProducts > 0 ? Math.round((cat.count / totalProducts) * 100) : 0;
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => onSelectCategory(cat.key)}
                  className="w-full text-left space-y-1.5 p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group block"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 group-hover:text-[#16325C] dark:group-hover:text-sky-400 truncate flex items-center gap-2 min-w-0">
                      <span className={`inline-flex items-center justify-center w-5 h-5 rounded-md ${theme.bg} ${theme.text} shrink-0`}>
                        <CategoryIcon visualKey={theme.visualKey} className="w-3.5 h-3.5" />
                      </span>
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="font-mono-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                      {cat.count.toLocaleString('en-US')} {t('รายการ', 'items')} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${theme.bar} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, 3)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Quick Actions (4 cols on PC) */}
        <div className="lg:col-span-4 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 flex flex-col justify-between min-w-0">
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('ทางลัดด่วน', 'Quick Actions')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('เมนูลัดสำหรับการทำงานด่วน', 'Shortcuts for frequent operations')}
            </p>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('quotation')}
                className="w-full min-h-[46px] flex items-center justify-between px-4 py-3 rounded-xl bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Package className="w-4 h-4 text-[#16325C] dark:text-sky-400 shrink-0" />
                  <span className="truncate">{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('backorder-records')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="truncate">{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-xs font-bold tabular-nums shrink-0">
                  {totalBackorders}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                </span>
                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                  {customersCount} {t('ราย', 'customers')}
                </span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 text-center">
            {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
          </div>
        </div>
      </div>
    </div>
  );
};
