import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Info,
  Lightbulb,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  clampGuidePageIndex,
  filterGuideChaptersByQuery,
  getVisibleGuideChapters,
  pickText,
} from '../shared/guideContent';
import { getLocale } from '../shared/i18n';
import { isCashEligibleTerm } from '../shared/quotationMath';
import type { QuotationItem, UserRole } from '../shared/types';
import { QuotationA4Sheet } from './QuotationA4Sheet';
import { ResponsiveA4Preview } from './ResponsiveA4Preview';

interface GuidePageProps {
  userRole: UserRole;
}

export const GuidePage: React.FC<GuidePageProps> = ({ userRole }) => {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string>('overview');
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  // Interactive quotation sample controls
  const [samplePaymentTerm, setSamplePaymentTerm] = useState('30');
  const [sampleIncludeFree, setSampleIncludeFree] = useState(true);
  const [sampleIncludeVat, setSampleIncludeVat] = useState(true);

  const visibleChapters = useMemo(
    () => getVisibleGuideChapters(userRole),
    [userRole]
  );

  const filteredChapters = useMemo(
    () => filterGuideChaptersByQuery(visibleChapters, searchQuery, lang),
    [visibleChapters, searchQuery, lang]
  );

  const activeIndex = useMemo(() => {
    const found = filteredChapters.findIndex((c) => c.id === activeChapterId);
    return found >= 0 ? found : 0;
  }, [filteredChapters, activeChapterId]);

  const activeChapter = filteredChapters[activeIndex] ?? null;

  useEffect(() => {
    if (!activeChapter && filteredChapters.length > 0) {
      setActiveChapterId(filteredChapters[0].id);
    } else if (
      activeChapter &&
      activeChapter.id !== activeChapterId
    ) {
      setActiveChapterId(activeChapter.id);
    }
  }, [activeChapter, activeChapterId, filteredChapters]);

  const goToChapterIndex = (nextIdx: number) => {
    const safeIdx = clampGuidePageIndex(nextIdx, filteredChapters.length);
    const target = filteredChapters[safeIdx];
    if (!target) return;
    setActiveChapterId(target.id);
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const roleDescription =
    userRole === 'Super Admin'
      ? t(
          'กำลังแสดงคู่มือฉบับเต็มสำหรับสิทธิ์ผู้ดูแลสูงสุด (ครบทุกฟังก์ชัน)',
          'Showing the complete manual for Super Admin access (all features)'
        )
      : userRole === 'Admin'
        ? t(
            'กำลังแสดงคู่มือตามสิทธิ์ผู้ดูแลระบบ (รวมรายการค้างส่ง รูปภาพ และซิงค์ข้อมูล)',
            'Showing manual sections for Admin access (incl. backorders, images & sync)'
          )
        : t(
            'กำลังแสดงคู่มือตามสิทธิ์ผู้ใช้งานทั่วไป (งานขาย ใบเสนอราคา และดูข้อมูลค้างส่ง)',
            'Showing manual sections for Users access (sales, quotations & read-only backorders)'
          );

  const cashEligible = isCashEligibleTerm(samplePaymentTerm);
  const sampleItems: QuotationItem[] = [
    {
      id: 'sample-1',
      productId: 'prod-1',
      code: '01-01-1001',
      name: t('กลอนเหล็ก ชุบโครเมียม CR 4"', '4" Chrome-Plated Iron Slide Bolt'),
      pkg: '1 : 20',
      unit: t('โหล', 'Dozen'),
      basePrice: 65,
      customPrice: 65,
      qty: 10,
      customDiscount: '-',
      itemDiscVal: 5,
      statusMode: 'normal',
      includeCash: cashEligible,
      cashPercent: '3%',
      note: '-',
    },
    ...(sampleIncludeFree
      ? [
          {
            id: 'sample-2',
            productId: 'prod-3',
            code: '01-01-1231',
            name: t(
              'กลอนสับ SUS ห้องน้ำ CEGO หมุดทองเหลือง',
              'CEGO SUS Bathroom Slide Bolt (Brass Pin)'
            ),
            pkg: '1 : 24',
            unit: t('ตัว', 'Pcs'),
            basePrice: 55,
            customPrice: 55,
            qty: 1,
            customDiscount: '100%',
            itemDiscVal: 0,
            statusMode: 'free' as const,
            includeCash: false,
            cashPercent: '3%',
            note: '-',
          },
        ]
      : []),
  ];

  const todayStr = new Date().toLocaleDateString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const showUsersCol = true;
  const showAdminCol = userRole === 'Admin' || userRole === 'Super Admin';
  const showSuperAdminCol = userRole === 'Super Admin';

  return (
    <div className="flex flex-col gap-3 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      {/* Header + Search */}
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#16325C] dark:text-sky-400 shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {t('คู่มือการใช้งานระบบ', 'System User Guide')}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{roleDescription}</span>
          </p>
        </div>

        {/* Manual Search Box with Clear X */}
        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                e.preventDefault();
                setSearchQuery('');
              }
            }}
            data-search-input="true"
            placeholder={t('ค้นหาหัวข้อในคู่มือ...', 'Search guide topics...')}
            aria-label={t('ค้นหาคู่มือการใช้งาน', 'Search user guide')}
            className="w-full min-h-[40px] pl-9 pr-9 py-1.5 rounded-lg bg-white dark:bg-[#111A29] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#16325C]/30 dark:focus:ring-sky-500/30"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Chapter Dropdown */}
      {filteredChapters.length > 0 && (
        <div className="lg:hidden shrink-0 flex items-center gap-2">
          <select
            value={activeChapter?.id ?? ''}
            onChange={(e) => {
              const idx = filteredChapters.findIndex((c) => c.id === e.target.value);
              if (idx >= 0) goToChapterIndex(idx);
            }}
            aria-label={t('เลือกหน้าคู่มือ', 'Select guide page')}
            className="flex-1 min-w-0 min-h-[42px] rounded-lg bg-white dark:bg-[#111A29] border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            {filteredChapters.map((chapter, idx) => (
              <option key={chapter.id} value={chapter.id}>
                {String(idx + 1).padStart(2, '0')}. {pickText(chapter.title, lang)}
              </option>
            ))}
          </select>
          <span className="shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums px-2">
            {activeIndex + 1}/{filteredChapters.length}
          </span>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="flex-1 min-h-0 flex gap-4 overflow-hidden">
        {/* Desktop Chapter Index Rail */}
        <nav
          aria-label={t('สารบัญคู่มือการใช้งาน', 'Guide Table of Contents')}
          className="hidden lg:flex flex-col w-72 shrink-0 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
              {t('สารบัญคู่มือ', 'Contents')}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredChapters.length} {t('หน้า', 'pages')}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto scroll-touch p-2 space-y-1">
            {filteredChapters.map((chapter, idx) => {
              const isActive = chapter.id === activeChapter?.id;
              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => goToChapterIndex(idx)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-2.5 cursor-pointer ${
                    isActive
                      ? 'bg-[#16325C] text-white dark:bg-sky-600'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span
                    className={`shrink-0 text-xs font-bold tabular-nums mt-0.5 ${
                      isActive
                        ? 'text-sky-200 dark:text-sky-100'
                        : 'text-[#16325C] dark:text-sky-400'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-semibold leading-snug">
                    {pickText(chapter.title, lang)}
                  </span>
                </button>
              );
            })}
            {filteredChapters.length === 0 && (
              <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('ไม่พบหัวข้อที่ค้นหา', 'No matching topics')}
              </div>
            )}
          </div>
        </nav>

        {/* Active Guide Page Panel */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {!activeChapter ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
              <Search className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t('ไม่พบคู่มือที่ตรงกับคำค้นหา', 'No guide sections match your search')}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] text-white hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 cursor-pointer"
              >
                {t('แสดงคู่มือทั้งหมด', 'Show all sections')}
              </button>
            </div>
          ) : (
            <>
              {/* Chapter Body */}
              <div
                ref={contentScrollRef}
                className="flex-1 min-h-0 overflow-y-auto scroll-touch p-4 sm:p-6 space-y-5"
              >
                {/* Chapter Header */}
                <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-xs font-bold text-[#16325C] dark:text-sky-400 tabular-nums">
                    {t(
                      `หน้าที่ ${activeIndex + 1} จาก ${filteredChapters.length}`,
                      `Page ${activeIndex + 1} of ${filteredChapters.length}`
                    )}
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                    {pickText(activeChapter.title, lang)}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pickText(activeChapter.summary, lang)}
                  </p>
                </div>

                {/* Role Permissions Matrix (Overview page only) */}
                {activeChapter.permissionTable &&
                  activeChapter.permissionTable.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {t(
                          'สรุปสิทธิ์การใช้งานที่บัญชีของคุณเข้าถึงได้',
                          'Access Permissions Summary'
                        )}
                      </h4>
                      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                              <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                {t('ฟีเจอร์ / เมนู', 'Feature / Menu')}
                              </th>
                              {showUsersCol && (
                                <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                  {userRole === 'Users'
                                    ? t('สิทธิ์ของคุณ (Users)', 'Your Access (Users)')
                                    : 'Users'}
                                </th>
                              )}
                              {showAdminCol && (
                                <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                  {userRole === 'Admin'
                                    ? t('สิทธิ์ของคุณ (Admin)', 'Your Access (Admin)')
                                    : 'Admin'}
                                </th>
                              )}
                              {showSuperAdminCol && (
                                <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                  {t('สิทธิ์ของคุณ (Super Admin)', 'Your Access (Super Admin)')}
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {activeChapter.permissionTable.map((row, rowIdx) => (
                              <tr
                                key={rowIdx}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              >
                                <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {pickText(row.feature, lang)}
                                </td>
                                {showUsersCol && (
                                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                    {pickText(row.users, lang)}
                                  </td>
                                )}
                                {showAdminCol && (
                                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                    {pickText(row.admin, lang)}
                                  </td>
                                )}
                                {showSuperAdminCol && (
                                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                    {pickText(row.superAdmin, lang)}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                {/* Step-by-step Cards */}
                {activeChapter.kind === 'steps' && (
                  <div className="space-y-4">
                    {activeChapter.steps.map((step, sIdx) => (
                      <section
                        key={step.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D1522] p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="shrink-0 w-8 h-8 rounded-lg bg-[#16325C] dark:bg-sky-600 text-white text-sm font-bold flex items-center justify-center tabular-nums">
                            {sIdx + 1}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                              {t(`ขั้นตอนที่ ${sIdx + 1}: `, `Step ${sIdx + 1}: `)}
                              {pickText(step.title, lang)}
                            </h4>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                              {pickText(step.description, lang)}
                            </p>
                          </div>
                        </div>

                        <ul className="space-y-2 pl-2 sm:pl-11 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          {step.details.map((detail, dIdx) => (
                            <li key={dIdx} className="flex items-start gap-2">
                              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#16325C] dark:bg-sky-400 shrink-0" />
                              <span>{pickText(detail, lang)}</span>
                            </li>
                          ))}
                        </ul>

                        {step.tip && (
                          <div className="sm:ml-11 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                            <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                            <span>
                              <strong>{t('คำแนะนำ:', 'Tip:')}</strong>{' '}
                              {pickText(step.tip, lang)}
                            </span>
                          </div>
                        )}
                      </section>
                    ))}
                  </div>
                )}

                {/* Role-specific Notes */}
                {activeChapter.notes && activeChapter.notes.length > 0 && (
                  <div className="space-y-2">
                    {activeChapter.notes.map((note, nIdx) => (
                      <div
                        key={nIdx}
                        className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm ${
                          note.tone === 'warning'
                            ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                            : 'border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200'
                        }`}
                      >
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{pickText(note.text, lang)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive Live Quotation Sample */}
                {activeChapter.kind === 'sample' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
                      <select
                        value={samplePaymentTerm}
                        onChange={(e) => setSamplePaymentTerm(e.target.value)}
                        aria-label={t(
                          'เลือกเงื่อนไขชำระเงินตัวอย่าง',
                          'Select sample payment terms'
                        )}
                        className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-3 pr-8 py-1.5 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="เงินสด">{t('เงินสด', 'Cash')}</option>
                        <option value="30">{t('30 วัน', '30 Days')}</option>
                        <option value="60">{t('60 วัน', '60 Days')}</option>
                        <option value="90">{t('90 วัน', '90 Days')}</option>
                      </select>

                      <label className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sampleIncludeFree}
                          onChange={(e) => setSampleIncludeFree(e.target.checked)}
                          className="rounded text-[#16325C]"
                        />
                        <span>{t('มีสินค้าแถม', 'Free Item')}</span>
                      </label>

                      <label className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sampleIncludeVat}
                          onChange={(e) => setSampleIncludeVat(e.target.checked)}
                          className="rounded text-[#16325C]"
                        />
                        <span>VAT 7%</span>
                      </label>
                    </div>

                    <div className="bg-slate-100 dark:bg-slate-950 rounded-xl p-3 sm:p-5 border border-slate-200 dark:border-slate-800">
                      <ResponsiveA4Preview>
                        <QuotationA4Sheet
                          quoteNumber="QT6911001"
                          date={todayStr}
                          customerId="CUST-001"
                          customerName={t(
                            'บจก. ตัวอย่างฮาร์ดแวร์ จำกัด',
                            'Sample Hardware Co., Ltd.'
                          )}
                          customerBranch={t('สำนักงานใหญ่', 'Head Office')}
                          customerAddress={t(
                            '123 ถ.พระราม 3 กรุงเทพฯ 10120',
                            '123 Rama 3 Rd., Bangkok 10120'
                          )}
                          customerTaxId="0105551234567"
                          customerContact="02-111-2222"
                          customerShipping={t('ขนส่งเอกชน', 'Private Logistics')}
                          validDays="30"
                          paymentTerm={samplePaymentTerm}
                          note={t(
                            'ภาพตัวอย่างแสดงผลตามเงื่อนไขที่เลือก',
                            'Live preview based on selected terms'
                          )}
                          includeVat={sampleIncludeVat}
                          items={sampleItems}
                          lang={lang}
                        />
                      </ResponsiveA4Preview>
                    </div>
                  </div>
                )}
              </div>

              {/* Multi-Page Pagination Bar */}
              <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D1522] flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => goToChapterIndex(activeIndex - 1)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>{t('หน้าก่อนหน้า', 'Previous')}</span>
                </button>

                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {t(
                    `หน้า ${activeIndex + 1} / ${filteredChapters.length}`,
                    `Page ${activeIndex + 1} / ${filteredChapters.length}`
                  )}
                </span>

                <button
                  type="button"
                  disabled={activeIndex >= filteredChapters.length - 1}
                  onClick={() => goToChapterIndex(activeIndex + 1)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-xs sm:text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>{t('หน้าถัดไป', 'Next')}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
