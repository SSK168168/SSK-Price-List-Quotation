import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  Package,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { CategoryIcon } from './CategoryIcon';
import { buildCategoryCards } from '../shared/categoryRules';
import { getCategoryVisualTheme } from '../shared/categoryVisuals';
import {
  createPresetHomeLayout,
  getCategoryCardSizeClasses,
  getCategoryGridClass,
  getChartSizeClasses,
  getKpiGridClass,
  getKpiSizeClasses,
  getQuickActionsSizeClasses,
  getSectionSpanClass,
  HOME_LAYOUT_STORAGE_KEY,
  normalizeHomeLayoutConfig,
  type HomeCardSize,
  type HomeColumnSetting,
  type HomeLayoutConfig,
  type HomePresetKey,
  type HomeSectionLayout,
  type HomeSectionWidth,
} from '../shared/homeLayout';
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

type SectionKey = 'kpi' | 'categories' | 'chart' | 'quickActions';

function loadSavedLayout(): HomeLayoutConfig {
  try {
    const raw = localStorage.getItem(HOME_LAYOUT_STORAGE_KEY);
    if (!raw) return createPresetHomeLayout('auto');
    return normalizeHomeLayoutConfig(JSON.parse(raw));
  } catch {
    return createPresetHomeLayout('auto');
  }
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
  const [layout, setLayout] = useState<HomeLayoutConfig>(loadSavedLayout);
  const [isCustomizing, setIsCustomizing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(HOME_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore storage quota errors
    }
  }, [layout]);

  const totalProducts = products.length;
  const categoryCards = useMemo(
    () => buildCategoryCards(categoryRules, products, lang),
    [categoryRules, products, lang]
  );

  const activeCategoriesCount = categoryCards.length;
  const totalBackorders = backorders.length;

  const updateSection = (
    key: SectionKey,
    patch: Partial<HomeSectionLayout>
  ) => {
    setLayout((prev) => ({
      ...prev,
      preset: 'auto',
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
  };

  const applyPreset = (preset: HomePresetKey) => {
    setLayout((prev) => {
      const next = createPresetHomeLayout(preset);
      return {
        ...next,
        kpi: { ...next.kpi, visible: prev.kpi.visible },
        categories: { ...next.categories, visible: prev.categories.visible },
        chart: { ...next.chart, visible: prev.chart.visible },
        quickActions: { ...next.quickActions, visible: prev.quickActions.visible },
      };
    });
  };

  const resetLayout = () => {
    setLayout(createPresetHomeLayout('auto'));
  };

  const kpiClasses = getKpiSizeClasses(layout.kpi.size);
  const catClasses = getCategoryCardSizeClasses(layout.categories.size);
  const chartClasses = getChartSizeClasses(layout.chart.size);
  const qaClasses = getQuickActionsSizeClasses(layout.quickActions.size);

  const sizeOptions: { value: HomeCardSize; th: string; en: string }[] = [
    { value: 'compact', th: 'เล็ก', en: 'S' },
    { value: 'standard', th: 'กลาง', en: 'M' },
    { value: 'large', th: 'ใหญ่', en: 'L' },
  ];

  const kpiColOptions: HomeColumnSetting[] = ['auto', 1, 2, 3];
  const catColOptions: HomeColumnSetting[] = ['auto', 1, 2, 3, 4, 5];
  const chartWidthOptions: { value: HomeSectionWidth; th: string; en: string }[] = [
    { value: '2/3', th: '2/3', en: '2/3' },
    { value: '1/2', th: '1/2', en: '1/2' },
    { value: 'full', th: 'เต็ม', en: 'Full' },
  ];
  const qaWidthOptions: { value: HomeSectionWidth; th: string; en: string }[] = [
    { value: '1/3', th: '1/3', en: '1/3' },
    { value: '1/2', th: '1/2', en: '1/2' },
    { value: 'full', th: 'เต็ม', en: 'Full' },
  ];

  const allHidden =
    !layout.kpi.visible &&
    !layout.categories.visible &&
    !layout.chart.visible &&
    !layout.quickActions.visible;

  const renderSizeButtons = (sectionKey: SectionKey, current: HomeCardSize) => (
    <div
      role="group"
      aria-label={t('เลือกขนาด', 'Select size')}
      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
    >
      {sizeOptions.map((opt) => {
        const active = current === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => updateSection(sectionKey, { size: opt.value })}
            className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
              active
                ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {t(opt.th, opt.en)}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6 animate-data-reveal pb-6 w-full max-w-full overflow-x-hidden">
      {/* Top Toolbar: Responsive Fit Preset & Layout Editor Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {t(
            'ภาพรวมระบบและหมวดหมู่สินค้า',
            'Catalog overview & category summary'
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCustomizing((prev) => !prev)}
            aria-expanded={isCustomizing}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              isCustomizing
                ? 'bg-[#16325C] dark:bg-sky-600 text-white border-transparent shadow-xs'
                : 'bg-white dark:bg-[#111A29] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {isCustomizing ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{t('เสร็จสิ้นการปรับขนาด', 'Done Customizing')}</span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t('ปรับขนาดหน้าหลัก', 'Customize Layout')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Layout & Size Customizer */}
      {isCustomizing && (
        <section
          aria-label={t('แผงปรับขนาดการ์ดและฟังก์ชันหน้าหลัก', 'Home layout & size customizer')}
          className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t('ปรับขนาดแต่ละการ์ดและฟังก์ชัน', 'Adjust Card & Section Sizes')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'เลือกขนาดและจำนวนคอลัมน์ให้พอดีกับหน้าจอ PC แท็บเล็ต และมือถือ',
                  'Tune sizes and columns for PC, tablet, and mobile screens'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label={t('ขนาดภาพรวมด่วน', 'Quick layout preset')}
                className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                {(
                  [
                    { key: 'auto', th: 'พอดีหน้าจอ', en: 'Auto Fit' },
                    { key: 'compact', th: 'กะทัดรัด', en: 'Compact' },
                    { key: 'standard', th: 'มาตรฐาน', en: 'Standard' },
                    { key: 'large', th: 'ใหญ่', en: 'Large' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPreset(p.key)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      layout.preset === p.key
                        ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t(p.th, p.en)}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={resetLayout}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('ค่าเริ่มต้น', 'Reset')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Control 1: KPI Summary */}
            <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('1. การ์ดสรุปยอดหลัก', '1. KPI Summary Cards')}
                </span>
                <button
                  type="button"
                  onClick={() => updateSection('kpi', { visible: !layout.kpi.visible })}
                  aria-label={t('สลับการแสดงการ์ดสรุปยอด', 'Toggle KPI cards visibility')}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {layout.kpi.visible ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('แสดง', 'Shown')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('ซ่อน', 'Hidden')}</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ขนาด:', 'Size:')}
                  </span>
                  {renderSizeButtons('kpi', layout.kpi.size)}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('คอลัมน์:', 'Cols:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {kpiColOptions.map((col) => (
                      <button
                        key={String(col)}
                        type="button"
                        onClick={() => updateSection('kpi', { columns: col })}
                        className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          layout.kpi.columns === col
                            ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {col === 'auto' ? t('อัตโนมัติ', 'Auto') : col}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Control 2: Product Type Cards */}
            <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('2. การ์ดประเภทสินค้าหลัก', '2. Category Cards')}
                </span>
                <button
                  type="button"
                  onClick={() => updateSection('categories', { visible: !layout.categories.visible })}
                  aria-label={t('สลับการแสดงการ์ดประเภทสินค้า', 'Toggle category cards visibility')}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {layout.categories.visible ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('แสดง', 'Shown')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('ซ่อน', 'Hidden')}</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ขนาด:', 'Size:')}
                  </span>
                  {renderSizeButtons('categories', layout.categories.size)}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('คอลัมน์:', 'Cols:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {catColOptions.map((col) => (
                      <button
                        key={String(col)}
                        type="button"
                        onClick={() => updateSection('categories', { columns: col })}
                        className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          layout.categories.columns === col
                            ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {col === 'auto' ? t('อัตโนมัติ', 'Auto') : col}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Control 3: Distribution Chart */}
            <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('3. กราฟสัดส่วนจำนวนสินค้า', '3. Distribution Chart')}
                </span>
                <button
                  type="button"
                  onClick={() => updateSection('chart', { visible: !layout.chart.visible })}
                  aria-label={t('สลับการแสดงกราฟสัดส่วน', 'Toggle chart visibility')}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {layout.chart.visible ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('แสดง', 'Shown')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('ซ่อน', 'Hidden')}</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ขนาด:', 'Size:')}
                  </span>
                  {renderSizeButtons('chart', layout.chart.size)}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ความกว้าง:', 'Width:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {chartWidthOptions.map((w) => (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() => updateSection('chart', { width: w.value })}
                        className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          layout.chart.width === w.value
                            ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {t(w.th, w.en)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Control 4: Quick Actions */}
            <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('4. ทางลัดด่วน', '4. Quick Actions')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateSection('quickActions', { visible: !layout.quickActions.visible })
                  }
                  aria-label={t('สลับการแสดงทางลัดด่วน', 'Toggle quick actions visibility')}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {layout.quickActions.visible ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('แสดง', 'Shown')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('ซ่อน', 'Hidden')}</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ขนาด:', 'Size:')}
                  </span>
                  {renderSizeButtons('quickActions', layout.quickActions.size)}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('ความกว้าง:', 'Width:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {qaWidthOptions.map((w) => (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() => updateSection('quickActions', { width: w.value })}
                        className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          layout.quickActions.width === w.value
                            ? 'bg-white dark:bg-slate-700 text-[#16325C] dark:text-sky-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {t(w.th, w.en)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {allHidden && (
        <div className="bg-white dark:bg-[#111A29] border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            {t('คุณซ่อนทุกฟังก์ชันในหน้าหลักไว้ชั่วคราว', 'All dashboard sections are currently hidden')}
          </p>
          <button
            type="button"
            onClick={resetLayout}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#16325C] text-white hover:bg-[#1E4278] transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t('แสดงฟังก์ชันทั้งหมดอีกครั้ง', 'Restore All Sections')}</span>
          </button>
        </div>
      )}

      {/* Section 1: KPI Summary Cards (Fits Mobile 2+1, Tablet & PC 3-across) */}
      {layout.kpi.visible && (
        <div
          data-section="kpi"
          data-size={layout.kpi.size}
          className={`grid ${getKpiGridClass(layout.kpi.columns)} gap-3 sm:gap-4`}
        >
          {/* Card 1: Total Products */}
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className={`w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${kpiClasses.card} shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400`}
          >
            <div className="space-y-0.5 min-w-0">
              <span className={`block font-semibold text-slate-500 dark:text-slate-400 leading-snug break-words ${kpiClasses.label}`}>
                {t('จำนวนรายการสินค้าทั้งหมด', 'Total Products')}
              </span>
              <div className={`${kpiClasses.value} font-extrabold text-slate-900 dark:text-slate-100 tabular-nums leading-tight`}>
                {totalProducts.toLocaleString('en-US')}{' '}
                <span className="text-[11px] sm:text-xs font-normal text-slate-500">
                  {t('รายการ', 'items')}
                </span>
              </div>
            </div>
            <div className={`${kpiClasses.iconBox} bg-[#16325C]/10 dark:bg-sky-500/15 text-[#16325C] dark:text-sky-400 flex items-center justify-center shrink-0`}>
              <Package className={kpiClasses.icon} />
            </div>
          </button>

          {/* Card 2: Categories Count */}
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className={`w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${kpiClasses.card} shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400`}
          >
            <div className="space-y-0.5 min-w-0">
              <span className={`block font-semibold text-slate-500 dark:text-slate-400 leading-snug break-words ${kpiClasses.label}`}>
                {t('แยกประเภทสินค้า', 'Product Categories')}
              </span>
              <div className={`${kpiClasses.value} font-extrabold text-slate-900 dark:text-slate-100 tabular-nums leading-tight`}>
                {activeCategoriesCount}{' '}
                <span className="text-[11px] sm:text-xs font-normal text-slate-500">
                  {t('ประเภท', 'categories')}
                </span>
              </div>
            </div>
            <div className={`${kpiClasses.iconBox} bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0`}>
              <FolderKanban className={kpiClasses.icon} />
            </div>
          </button>

          {/* Card 3: Backorders */}
          <button
            type="button"
            onClick={() => onNavigate('backorder-records')}
            className={`w-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${kpiClasses.card} shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400 ${
              layout.kpi.columns === 'auto' ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 leading-snug">
                <span className={`font-semibold text-slate-500 dark:text-slate-400 ${kpiClasses.label}`}>
                  {t('ยอดรายการค้างส่ง', 'Backorder Records')}
                </span>
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                  · {t('รอดำเนินการ', 'Pending')}
                </span>
              </div>
              <div className={`${kpiClasses.value} font-extrabold text-slate-900 dark:text-slate-100 tabular-nums leading-tight`}>
                {totalBackorders}{' '}
                <span className="text-[11px] sm:text-xs font-normal text-slate-500">
                  {t('รายการ', 'items')}
                </span>
              </div>
            </div>
            <div className={`${kpiClasses.iconBox} bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0`}>
              <Truck className={kpiClasses.icon} />
            </div>
          </button>
        </div>
      )}

      {/* Section 2: Product Type Cards (Fetched dynamically from Price list Column I) */}
      {layout.categories.visible && (
        <div
          data-section="categories"
          data-size={layout.categories.size}
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-[#16325C] dark:text-sky-400 shrink-0" />
              <span>{t('ประเภทสินค้าหลัก', 'Main Product Categories')}</span>
            </h3>
            <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              {t('คลิกการ์ดเพื่อกรองสินค้าทันที', 'Click card to filter products instantly')}
            </span>
          </div>

          <div
            className={`grid ${getCategoryGridClass(
              layout.categories.columns,
              layout.categories.size
            )} gap-3 sm:gap-4`}
          >
            {categoryCards.map((cat) => {
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  data-visual-key={theme.visualKey}
                  onClick={() => onSelectCategory(cat.key)}
                  className={`w-full h-full text-left bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${catClasses.card} shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group flex flex-col justify-between min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`${catClasses.iconBox} ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border}`}
                    >
                      <CategoryIcon visualKey={theme.visualKey} className={catClasses.icon} />
                    </div>
                    <div className="text-right min-w-0">
                      <span className={`${catClasses.count} font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none block`}>
                        {cat.count.toLocaleString('en-US')}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                        {t('รายการ', 'items')}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <h4 className={`${catClasses.title} font-bold text-slate-900 dark:text-white group-hover:text-[#16325C] dark:group-hover:text-sky-400 transition-colors leading-snug break-words`}>
                      {cat.name}
                    </h4>
                    {catClasses.showDescription && (
                      <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 line-clamp-1 sm:line-clamp-2 leading-relaxed">
                        {cat.description}
                      </p>
                    )}
                  </div>

                  <div className={`border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between font-semibold text-[#16325C] dark:text-sky-400 ${catClasses.footer}`}>
                    <span className="truncate">{t('ดูรายการสินค้า', 'View products')}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 3: Analytics & Quick Actions */}
      {(layout.chart.visible || layout.quickActions.visible) && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Distribution Chart */}
          {layout.chart.visible && (
            <div
              data-section="chart"
              data-size={layout.chart.size}
              className={`${getSectionSpanClass(layout.chart.width, '2/3')} bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${chartClasses.card} shadow-sm min-w-0`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    {t('สัดส่วนจำนวนสินค้าแยกตามประเภท', 'Product Distribution by Category')}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    {t('สัดส่วนเปอร์เซ็นต์เทียบกับจำนวนสินค้าทั้งหมด', 'Percentage share against total catalog')}
                  </p>
                </div>
              </div>

              <div className={chartClasses.list}>
                {categoryCards.map((cat) => {
                  const pct = totalProducts > 0 ? Math.round((cat.count / totalProducts) * 100) : 0;
                  const theme = getCategoryVisualTheme(cat.name, cat.codes);

                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => onSelectCategory(cat.key)}
                      className={`w-full text-left ${chartClasses.row} hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400`}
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
                      <div className={`w-full ${chartClasses.bar} rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden`}>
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
          )}

          {/* Quick Actions */}
          {layout.quickActions.visible && (
            <div
              data-section="quickActions"
              data-size={layout.quickActions.size}
              className={`${getSectionSpanClass(layout.quickActions.width, '1/3')} bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 ${qaClasses.card} shadow-sm flex flex-col justify-between min-w-0`}
            >
              <div className="space-y-2.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('ทางลัดด่วน', 'Quick Actions')}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                  {t('เมนูลัดสำหรับการทำงานด่วน', 'Shortcuts for frequent operations')}
                </p>

                <div className={qaClasses.list}>
                  <button
                    type="button"
                    onClick={() => onNavigate('quotation')}
                    className={`w-full flex items-center justify-between gap-2 bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-semibold shadow-sm transition-colors ${qaClasses.button}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className={`w-full flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold transition-colors ${qaClasses.button}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Package className="w-4 h-4 text-[#16325C] dark:text-sky-400 shrink-0" />
                      <span className="truncate">{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('backorder-records')}
                    className={`w-full flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold transition-colors ${qaClasses.button}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="truncate">{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                    </span>
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                      {totalBackorders}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('customers')}
                    className={`w-full flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold transition-colors ${qaClasses.button}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">
                      {customersCount} {t('ราย', 'customers')}
                    </span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 text-center">
                {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
