import React from 'react';
import {
  ArrowRight,
  ClipboardList,
  FileText,
  FolderKanban,
  Package,
  Plus,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getCategoryLabel } from '../shared/i18n';
import { MAIN_CATEGORIES } from '../shared/quotationMath';
import type { BackorderRecord, CategoryCode, PageId, Product, UserRole } from '../shared/types';

interface HomePageProps {
  products: Product[];
  backorders: BackorderRecord[];
  customersCount: number;
  quotationsCount: number;
  userRole: UserRole;
  onNavigate: (page: PageId) => void;
  onSelectCategory: (categoryCode: CategoryCode) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  products,
  backorders,
  customersCount,
  quotationsCount,
  userRole,
  onNavigate,
  onSelectCategory,
}) => {
  const { lang, t } = useLanguage();

  const totalProducts = products.length;

  const categoryCounts: Record<CategoryCode, number> = {
    HARDWARE: 0,
    CONSTRUCTION: 0,
    TOOLS: 0,
  };

  for (const p of products) {
    if (categoryCounts[p.category] !== undefined) {
      categoryCounts[p.category]++;
    } else {
      categoryCounts.HARDWARE++;
    }
  }

  const activeCategoriesCount = MAIN_CATEGORIES.filter(
    (cat) => (categoryCounts[cat.code] || 0) > 0
  ).length;

  const totalBackorders = backorders.length;

  const categoryThemeMap: Record<CategoryCode, { bg: string; text: string; border: string; bar: string }> = {
    HARDWARE: {
      bg: 'bg-blue-50 dark:bg-blue-950/40',
      text: 'text-blue-600 dark:text-blue-400',
      border: 'border-blue-200 dark:border-blue-800',
      bar: 'bg-blue-600',
    },
    CONSTRUCTION: {
      bg: 'bg-emerald-50 dark:bg-emerald-950/40',
      text: 'text-emerald-600 dark:text-emerald-400',
      border: 'border-emerald-200 dark:border-emerald-800',
      bar: 'bg-emerald-600',
    },
    TOOLS: {
      bg: 'bg-amber-50 dark:bg-amber-950/40',
      text: 'text-amber-600 dark:text-amber-400',
      border: 'border-amber-200 dark:border-amber-800',
      bar: 'bg-amber-500',
    },
  };

  return (
    <div className="space-y-6 md:space-y-8 animate-data-reveal pb-8 w-full max-w-full overflow-x-hidden">


      {/* Section 1: KPI Summary Cards (Fully responsive for iPhone, iPad, Tablet, PC) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Card 1: Total Products */}
        <div
          onClick={() => onNavigate('products')}
          className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between"
        >
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('จำนวนรายการสินค้าทั้งหมด', 'Total Products')}
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {totalProducts.toLocaleString('en-US')} <span className="text-xs font-normal text-slate-500">{t('รายการ', 'items')}</span>
            </div>
            <div className="text-[11px] text-blue-600 dark:text-sky-400 font-medium flex items-center gap-1 pt-0.5">
              <span>{t('ดูรายการสินค้าทั้งหมด', 'View all products')}</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#16325C]/10 dark:bg-sky-500/15 text-[#16325C] dark:text-sky-400 flex items-center justify-center shrink-0">
            <Package className="w-6 h-6" />
          </div>
        </div>

        {/* Card 2: Categories Count */}
        <div
          onClick={() => onNavigate('products')}
          className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between"
        >
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('แยกหมวดหมู่ประเภทสินค้าทั้งหมด', 'Product Categories')}
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {activeCategoriesCount} <span className="text-xs font-normal text-slate-500">{t('หมวดหมู่', 'categories')}</span>
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 pt-0.5">
              <span>{t('ตามกฎ Category_Rules', 'According to Category_Rules')}</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <FolderKanban className="w-6 h-6" />
          </div>
        </div>

        {/* Card 3: Backorders */}
        <div
          onClick={() => onNavigate('backorder-records')}
          className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between sm:col-span-2 lg:col-span-1"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('ยอดรายการค้างส่ง', 'Backorder Records')}
              </span>
              <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                {t('รอดำเนินการ', 'Pending')}
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {totalBackorders} <span className="text-xs font-normal text-slate-500">{t('รายการ', 'items')}</span>
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1 pt-0.5">
              <span>{t('จัดการรายการค้างส่ง', 'Manage backorders')}</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Truck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Section 2: Product Type Cards (Based on Category_Rules) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#16325C] dark:text-sky-400" />
            <span>{t('หมวดหมู่สินค้าหลัก (Category_Rules)', 'Main Product Categories (Category_Rules)')}</span>
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('คลิกการ์ดเพื่อกรองสินค้าทันที', 'Click card to filter products instantly')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MAIN_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.code] || 0;
            const theme = categoryThemeMap[cat.code] || categoryThemeMap.HARDWARE;
            const catMeta = getCategoryLabel(cat.code, lang);

            return (
              <div
                key={cat.code}
                onClick={() => onSelectCategory(cat.code)}
                className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`w-12 h-12 rounded-2xl ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border}`}>
                    <Package className="w-6 h-6" />
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {count.toLocaleString('en-US')}
                    </span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('รายการ', 'items')}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#16325C] dark:group-hover:text-sky-400 transition-colors">
                    {catMeta.label}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {catMeta.description}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-[#16325C] dark:text-sky-400">
                  <span>{t('ดูรายการสินค้า', 'View products')}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Analytics & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Horizontal Bar Chart (2 columns) */}
        <div className="lg:col-span-2 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('สัดส่วนจำนวนสินค้าแยกตามประเภท', 'Product Distribution by Category')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('สัดส่วนเปอร์เซ็นต์เทียบกับจำนวนสินค้าทั้งหมดตามกฎ Category_Rules', 'Percentage share against total catalog')}
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            {MAIN_CATEGORIES.map((cat) => {
              const count = categoryCounts[cat.code] || 0;
              const pct = totalProducts > 0 ? Math.round((count / totalProducts) * 100) : 0;
              const theme = categoryThemeMap[cat.code] || categoryThemeMap.HARDWARE;
              const catMeta = getCategoryLabel(cat.code, lang);

              return (
                <div
                  key={cat.code}
                  onClick={() => onSelectCategory(cat.code)}
                  className="space-y-1.5 p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 group-hover:text-[#16325C] dark:group-hover:text-sky-400 truncate">
                      {catMeta.label}
                    </span>
                    <span className="font-mono-nums font-bold text-slate-900 dark:text-slate-100 shrink-0">
                      {count.toLocaleString('en-US')} {t('รายการ', 'items')} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${theme.bar} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, 3)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Quick Actions (1 column) */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('ทางลัดด่วน (Quick Actions)', 'Quick Actions')}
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
                <span className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4" />
                  <span>{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Package className="w-4 h-4 text-[#16325C] dark:text-sky-400" />
                  <span>{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('backorder-records')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <ClipboardList className="w-4 h-4 text-amber-600" />
                  <span>{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-xs font-bold tabular-nums">
                  {totalBackorders}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {customersCount} {t('ราย', 'customers')}
                </span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 text-center">
            {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ · ระบบจัดการองค์กร', 'Srisongsakul Lohakit · Enterprise Management')}
          </div>
        </div>
      </div>
    </div>
  );
};
