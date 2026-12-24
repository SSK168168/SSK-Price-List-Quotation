import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Info,
  Lightbulb,
  Lock,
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
  const [sampleShowInternalNote, setSampleShowInternalNote] = useState(true);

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
            'กำลังแสดงคู่มือตามสิทธิ์พนักงานขาย (งานขาย ใบเสนอราคา และดูข้อมูลค้างส่ง)',
            'Showing manual sections for Sale access (sales, quotations & read-only backorders)'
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
            <BookOpen className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('คู่มือการใช้งานระบบ', 'System User Guide')}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#248A3D] dark:text-[#30D158] shrink-0" />
            <span>{roleDescription}</span>
          </p>
        </div>

        {/* Manual Search Box with Clear X */}
        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
            className="w-full min-h-[40px] pl-10 pr-9 py-1.5 rounded-full bg-[var(--macos-surface)] border border-[var(--macos-hairline)] text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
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
            className="flex-1 min-w-0 min-h-[42px] rounded-xl bg-[var(--macos-surface)] border border-[var(--macos-hairline)] px-3 py-2 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {filteredChapters.map((chapter, idx) => (
              <option key={chapter.id} value={chapter.id}>
                {String(idx + 1).padStart(2, '0')}. {pickText(chapter.title, lang)}
              </option>
            ))}
          </select>
          <span className="shrink-0 text-xs font-semibold text-[var(--macos-text-secondary)] tabular-nums px-2">
            {activeIndex + 1}/{filteredChapters.length}
          </span>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="flex-1 min-h-0 flex gap-4 overflow-hidden">
        {/* Desktop Chapter Index Rail */}
        <nav
          aria-label={t('สารบัญคู่มือการใช้งาน', 'Guide Table of Contents')}
          className="hidden lg:flex flex-col w-72 shrink-0 macos-panel overflow-hidden"
        >
          <div className="shrink-0 px-4 py-3 border-b border-[var(--macos-hairline)] flex items-center justify-between">
            <span className="text-xs font-bold text-[#1D1D1F]/85 dark:text-[#F5F5F7] uppercase tracking-wide">
              {t('สารบัญคู่มือ', 'Contents')}
            </span>
            <span className="text-xs font-semibold text-[var(--macos-text-secondary)] tabular-nums">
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
                  className={`w-full text-left px-3 py-2.5 rounded-[10px] transition-colors flex items-start gap-2.5 cursor-pointer ${
                    isActive
                      ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                      : 'text-[#1D1D1F]/85 dark:text-[#D1D1D6] hover:bg-[#F2F2F7] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <span
                    className={`shrink-0 text-xs font-bold tabular-nums mt-0.5 ${
                      isActive
                        ? 'text-white/85'
                        : 'text-[#007AFF] dark:text-[#0A84FF]'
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
              <div className="px-3 py-6 text-center text-xs text-[var(--macos-text-secondary)]">
                {t('ไม่พบหัวข้อที่ค้นหา', 'No matching topics')}
              </div>
            )}
          </div>
        </nav>

        {/* Active Guide Page Panel */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col macos-panel overflow-hidden">
          {!activeChapter ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
              <Search className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366]" />
              <p className="text-sm font-semibold text-[#1D1D1F]/85 dark:text-[#F5F5F7]">
                {t('ไม่พบคู่มือที่ตรงกับคำค้นหา', 'No guide sections match your search')}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-1 px-4 py-1.5 rounded-full text-xs font-semibold bg-[#007AFF] text-white hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] cursor-pointer transition-colors"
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
                <div className="pb-4 border-b border-[var(--macos-hairline)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#007AFF] dark:text-[#0A84FF] tabular-nums">
                      {t(
                        `บทที่ ${activeIndex + 1} จาก ${filteredChapters.length}`,
                        `Chapter ${activeIndex + 1} of ${filteredChapters.length}`
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[var(--macos-text-secondary)] tabular-nums">
                      {Math.round(((activeIndex + 1) / Math.max(1, filteredChapters.length)) * 100)}%
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#007AFF] dark:bg-[#0A84FF] transition-all duration-300"
                      style={{
                        width: `${Math.round(((activeIndex + 1) / Math.max(1, filteredChapters.length)) * 100)}%`,
                      }}
                    />
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] pt-0.5">
                    {pickText(activeChapter.title, lang)}
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] leading-relaxed">
                    {pickText(activeChapter.summary, lang)}
                  </p>
                </div>

                {/* Role Permissions Matrix (Overview page only) */}
                {activeChapter.permissionTable &&
                  activeChapter.permissionTable.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {t(
                          'สรุปสิทธิ์การใช้งานที่บัญชีของคุณเข้าถึงได้',
                          'Access Permissions Summary'
                        )}
                      </h4>
                      <div className="overflow-x-auto overflow-y-auto max-h-[60vh] scroll-touch macos-inset-group">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead className="macos-table-sticky-head">
                            <tr className="text-center">
                              <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">
                                {t('ฟีเจอร์ / เมนู', 'Feature / Menu')}
                              </th>
                              {showUsersCol && (
                                <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">
                                  {userRole === 'Sale'
                                    ? t('สิทธิ์ของคุณ (Sale)', 'Your Access (Sale)')
                                    : 'Sale'}
                                </th>
                              )}
                              {showAdminCol && (
                                <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">
                                  {userRole === 'Admin'
                                    ? t('สิทธิ์ของคุณ (Admin)', 'Your Access (Admin)')
                                    : 'Admin'}
                                </th>
                              )}
                              {showSuperAdminCol && (
                                <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">
                                  {t('สิทธิ์ของคุณ (Super Admin)', 'Your Access (Super Admin)')}
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                            {activeChapter.permissionTable.map((row, rowIdx) => (
                              <tr
                                key={rowIdx}
                                className="hover:bg-[#007AFF]/[0.04] dark:hover:bg-[#0A84FF]/[0.08]"
                              >
                                <td className="py-2.5 px-3 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">
                                  {pickText(row.feature, lang)}
                                </td>
                                {showUsersCol && (
                                  <td className="py-2.5 px-3 text-[var(--macos-text-secondary)]">
                                    {pickText(row.users, lang)}
                                  </td>
                                )}
                                {showAdminCol && (
                                  <td className="py-2.5 px-3 text-[var(--macos-text-secondary)]">
                                    {pickText(row.admin, lang)}
                                  </td>
                                )}
                                {showSuperAdminCol && (
                                  <td className="py-2.5 px-3 text-[var(--macos-text-secondary)]">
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

                {/* Reference Tables (Promo cheat-sheet, Keyboard shortcuts) */}
                {activeChapter.referenceTables &&
                  activeChapter.referenceTables.map((table, tIdx) => (
                    <div key={tIdx} className="space-y-2">
                      <h4 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {pickText(table.title, lang)}
                      </h4>
                      {/* Mobile stacked cards */}
                      <div className="md:hidden macos-inset-group divide-y divide-[var(--macos-hairline-subtle)]">
                        {table.rows.map((row, rIdx) => (
                          <div key={rIdx} className="p-3.5 space-y-1.5 text-xs">
                            <div className="font-mono font-semibold text-[#0055B3] dark:text-sky-300 leading-snug">
                              {pickText(row.syntax, lang)}
                            </div>
                            <p className="text-[#1D1D1F]/85 dark:text-[#D1D1D6] leading-relaxed">
                              {pickText(row.meaning, lang)}
                            </p>
                            <div className="text-[11px] text-[var(--macos-text-secondary)]">
                              <span className="font-semibold">{pickText(table.columns[2], lang)}:</span>{' '}
                              {pickText(row.example, lang)}
                            </div>
                          </div>
                        ))}
                      </div>
                      {/* Desktop / Tablet table */}
                      <div className="hidden md:block overflow-x-auto scroll-touch macos-inset-group">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead className="macos-table-sticky-head">
                            <tr>
                              <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                {pickText(table.columns[0], lang)}
                              </th>
                              <th className="py-2.5 px-3 font-bold">
                                {pickText(table.columns[1], lang)}
                              </th>
                              <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                                {pickText(table.columns[2], lang)}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                            {table.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className="hover:bg-[#007AFF]/[0.04] dark:hover:bg-[#0A84FF]/[0.08]"
                              >
                                <td className="py-2.5 px-3 font-mono text-[11px] sm:text-xs font-semibold text-[#0055B3] dark:text-sky-300 align-top">
                                  {pickText(row.syntax, lang)}
                                </td>
                                <td className="py-2.5 px-3 text-[#1D1D1F]/85 dark:text-[#D1D1D6] align-top">
                                  {pickText(row.meaning, lang)}
                                </td>
                                <td className="py-2.5 px-3 text-[var(--macos-text-secondary)] align-top whitespace-nowrap">
                                  {pickText(row.example, lang)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}

                {/* Step-by-step Cards */}
                {activeChapter.kind === 'steps' && (
                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline)]">
                    {activeChapter.steps.map((step, sIdx) => (
                      <section
                        key={step.id}
                        className="p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="shrink-0 w-8 h-8 rounded-[10px] bg-[#007AFF] dark:bg-[#0A84FF] text-white text-sm font-bold flex items-center justify-center tabular-nums shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]">
                            {sIdx + 1}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {t(`ขั้นตอนที่ ${sIdx + 1}: `, `Step ${sIdx + 1}: `)}
                              {pickText(step.title, lang)}
                            </h4>
                            <p className="text-xs sm:text-sm text-[var(--macos-text-secondary)] leading-relaxed">
                              {pickText(step.description, lang)}
                            </p>
                          </div>
                        </div>

                        <ul className="space-y-2 pl-2 sm:pl-11 text-xs sm:text-sm text-[#1D1D1F]/85 dark:text-[#D1D1D6] leading-relaxed">
                          {step.details.map((detail, dIdx) => (
                            <li key={dIdx} className="flex items-start gap-2">
                              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] shrink-0" />
                              <span>{pickText(detail, lang)}</span>
                            </li>
                          ))}
                        </ul>

                        {step.tip && (
                          <div className="sm:ml-11 flex items-start gap-2 rounded-xl border border-amber-500/25 dark:border-amber-400/25 bg-amber-500/[0.08] dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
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
                        className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                          note.tone === 'warning'
                            ? 'border-amber-500/25 dark:border-amber-400/25 bg-amber-500/[0.08] dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                            : 'border-[#007AFF]/20 dark:border-[#0A84FF]/30 bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/12 text-[#0055B3] dark:text-sky-200'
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
                        className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[38px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-full pl-3.5 pr-8 py-1.5 text-base sm:text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        <option value="เงินสด">{t('เงินสด', 'Cash')}</option>
                        <option value="30">{t('30 วัน', '30 Days')}</option>
                        <option value="60">{t('60 วัน', '60 Days')}</option>
                        <option value="90">{t('90 วัน', '90 Days')}</option>
                      </select>

                      <label className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sampleIncludeFree}
                          onChange={(e) => setSampleIncludeFree(e.target.checked)}
                          className="rounded text-[#007AFF]"
                        />
                        <span>{t('มีสินค้าแถม', 'Free Item')}</span>
                      </label>

                      <label className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sampleIncludeVat}
                          onChange={(e) => setSampleIncludeVat(e.target.checked)}
                          className="rounded text-[#007AFF]"
                        />
                        <span>VAT 7%</span>
                      </label>

                      <label className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.08] dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sampleShowInternalNote}
                          onChange={(e) => setSampleShowInternalNote(e.target.checked)}
                          className="rounded text-amber-600"
                        />
                        <span>{t('หมายเหตุภายใน', 'Internal Note')}</span>
                      </label>
                    </div>

                    {sampleShowInternalNote && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 dark:border-amber-400/25 bg-amber-500/[0.09] dark:bg-amber-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div className="min-w-0">
                          <div className="font-bold">
                            {t('หมายเหตุภายใน (ไม่แสดงใน A4)', 'Internal Note (Not shown on A4)')}
                          </div>
                          <p className="text-xs mt-0.5 opacity-90">
                            {t(
                              'นัดส่งวันจันทร์บ่าย ลูกค้ารายนี้ขอราคาพิเศษจากยอดสั่งรวมทั้งเดือน — ข้อความนี้จะไม่ถูกพิมพ์ลงใบ A4 ด้านล่าง',
                              'Delivery scheduled Monday afternoon; special rate approved for monthly volume — excluded from the A4 sheet below.'
                            )}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="bg-[#E5E5EA]/75 dark:bg-[#161618]/80 rounded-2xl p-3 sm:p-5 border border-[var(--macos-hairline)]">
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
              <div className="shrink-0 px-3 sm:px-4 py-3 border-t border-[var(--macos-hairline)] macos-toolbar flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => goToChapterIndex(activeIndex - 1)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] max-w-[44%] px-3 sm:px-3.5 py-1.5 rounded-full macos-glass-btn text-xs sm:text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {activeIndex > 0
                      ? pickText(filteredChapters[activeIndex - 1].shortTitle, lang)
                      : t('หน้าก่อนหน้า', 'Previous')}
                  </span>
                </button>

                <span className="text-xs font-bold text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                  {activeIndex + 1} / {filteredChapters.length}
                </span>

                <button
                  type="button"
                  disabled={activeIndex >= filteredChapters.length - 1}
                  onClick={() => goToChapterIndex(activeIndex + 1)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] max-w-[44%] px-3 sm:px-4 py-1.5 rounded-full macos-nav-active text-xs sm:text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                >
                  <span className="truncate">
                    {activeIndex < filteredChapters.length - 1
                      ? pickText(filteredChapters[activeIndex + 1].shortTitle, lang)
                      : t('หน้าถัดไป', 'Next')}
                  </span>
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
