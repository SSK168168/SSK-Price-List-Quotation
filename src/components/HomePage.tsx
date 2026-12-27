import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronRight,
  Clock,
  FileText,
  Info,
  Package,
  ShoppingBag,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { CategoryIcon } from './CategoryIcon';
import { canViewBackorderRecords, formatBackorderDateDisplay } from '../shared/backorderUtils';
import { buildCategoryCards } from '../shared/categoryRules';
import { getCategoryVisualTheme } from '../shared/categoryVisuals';
import {
  formatNotificationMessageWithActorName,
  isSuperAdminNotificationActor,
  resolveNotificationActorName,
  stripLeadingActorFromMessage,
  type ActorNameSource,
} from '../shared/notificationHelpers';
import { formatPrice } from '../shared/quotationMath';
import { sortQuotationsForHistory } from '../shared/quotationSort';
import { formatNotificationTimestamp } from '../shared/syncDisplay';
import type {
  ActiveUserPresence,
  BackorderRecord,
  CategoryRuleItem,
  NotificationCategory,
  PageId,
  Product,
  QuotationRecord,
  RealtimeNotification,
  UserAccount,
  UserRole,
} from '../shared/types';

interface HomePageProps {
  products: Product[];
  backorders: BackorderRecord[];
  quotations?: QuotationRecord[];
  categoryRules: CategoryRuleItem[];
  customersCount: number;
  quotationsCount: number;
  notifications?: RealtimeNotification[];
  users?: UserAccount[];
  onlineUsers?: ActiveUserPresence[];
  currentUser?: ActorNameSource | null;
  unreadNotifications?: number;
  userRole: UserRole;
  onNavigate: (page: PageId) => void;
  onSelectCategory: (categoryKey: string) => void;
  onOpenNotifications?: (notificationId?: string) => void;
  onSelectActivity?: (notificationId: string) => void;
  onOpenQuotation?: (quoteNumber: string) => void;
  onOpenBackorder?: (backorderId: string) => void;
}

function renderActivityIcon(category: NotificationCategory) {
  switch (category) {
    case 'product':
      return <Package className="w-3.5 h-3.5" />;
    case 'quotation':
      return <FileText className="w-3.5 h-3.5" />;
    case 'backorder':
      return <Truck className="w-3.5 h-3.5" />;
    case 'customer':
      return <Users className="w-3.5 h-3.5" />;
    case 'user':
      return <UserCheck className="w-3.5 h-3.5" />;
    default:
      return <Info className="w-3.5 h-3.5" />;
  }
}

function getActivityIconTone(category: NotificationCategory): string {
  switch (category) {
    case 'product':
      return 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#409CFF]';
    case 'quotation':
      return 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/18 dark:text-indigo-300';
    case 'backorder':
      return 'bg-[#FF9500]/15 text-amber-700 dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A]';
    case 'customer':
      return 'bg-[#34C759]/15 text-[#1D7F3C] dark:bg-[#30D158]/18 dark:text-[#30D158]';
    case 'user':
      return 'bg-violet-500/12 text-violet-600 dark:bg-violet-500/18 dark:text-violet-300';
    default:
      return 'bg-[#F2F2F7] text-[var(--macos-text-secondary)] dark:bg-[#323236] dark:text-[#D1D1D6]';
  }
}

export const HomePage: React.FC<HomePageProps> = ({
  products,
  backorders,
  quotations = [],
  categoryRules,
  customersCount,
  quotationsCount,
  notifications = [],
  users = [],
  onlineUsers = [],
  currentUser,
  unreadNotifications = 0,
  userRole,
  onNavigate,
  onSelectCategory,
  onOpenNotifications,
  onSelectActivity,
  onOpenQuotation,
  onOpenBackorder,
}) => {
  const { lang, t } = useLanguage();
  const canSeeBackorders = canViewBackorderRecords(userRole);
  const [recentTab, setRecentTab] = useState<'quotations' | 'backorders'>('quotations');

  const totalProducts = products.length;
  const categoryCards = useMemo(
    () => buildCategoryCards(categoryRules, products, lang),
    [categoryRules, products, lang]
  );

  const totalBackorders = backorders.length;
  const recentActivities = useMemo(() => notifications.slice(0, 10), [notifications]);
  const latestQuotations = useMemo(
    () => sortQuotationsForHistory(quotations, 'newest').slice(0, 6),
    [quotations]
  );
  const latestBackorders = useMemo(() => {
    return [...backorders]
      .sort((a, b) => {
        const ta = Date.parse(a.updatedAt || a.date || '') || 0;
        const tb = Date.parse(b.updatedAt || b.date || '') || 0;
        return tb - ta;
      })
      .slice(0, 6);
  }, [backorders]);
  const activeRecentTab = canSeeBackorders ? recentTab : 'quotations';
  const currentUserKey = String(currentUser?.username || '').trim().toLowerCase();
  const categoryGridCols =
    categoryCards.length <= 2
      ? 'grid-cols-2'
      : categoryCards.length <= 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : categoryCards.length <= 6
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : categoryCards.length === 14
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';

  return (
    <div className="flex-1 min-h-0 overflow-y-auto scroll-touch flex flex-col gap-2.5 sm:gap-3.5 pb-2.5 sm:pb-4 lg:pb-1 w-full max-w-full overflow-x-hidden">
      {/* Row 1: macOS Category Cards Section (2-up horizontal snap strip on mobile, balanced grid on sm+) */}
      <section className="order-2 lg:order-1 shrink-0 space-y-1.5 sm:space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] shrink-0">
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            </div>
            <h3 className="text-sm sm:text-[15px] font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('ประเภทสินค้าหลัก', 'Main Product Categories')}
            </h3>
            <span className="text-[11px] font-medium text-[var(--macos-text-secondary)] tabular-nums hidden sm:inline">
              · {categoryCards.length} {t('หมวดหมู่', 'categories')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline flex items-center gap-1 shrink-0 cursor-pointer py-1 px-2 rounded-lg hover:bg-[#007AFF]/8 transition-colors"
          >
            <span>{t('ดูสินค้าทั้งหมด', 'View all')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Horizontal 2-up snap-scroll on mobile so primary actions fit above the fold without clipped edges; balanced grid on sm+ */}
        <div className="relative">
          <div className={`flex sm:grid ${categoryGridCols} gap-2 sm:gap-2.5 overflow-x-auto sm:overflow-visible snap-x snap-mandatory sm:snap-none pb-0.5 sm:pb-0`}>
            {categoryCards.map((cat) => {
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  title={cat.name}
                  data-visual-key={theme.visualKey}
                  onClick={() => onSelectCategory(cat.key)}
                  className="shrink-0 w-[calc((100%-0.5rem)/2)] sm:w-full snap-start text-left macos-panel px-3 py-2 sm:py-2.5 hover:-translate-y-[1px] hover:bg-white/95 dark:hover:bg-white/[0.06] hover:border-black/[0.12] dark:hover:border-white/[0.14] transition-[transform,background-color,border-color,box-shadow] duration-150 cursor-pointer group flex flex-col justify-between gap-1.5 sm:gap-2 min-w-0 rounded-[16px] sm:rounded-[18px] overflow-hidden active:scale-[0.985]"
                >
                  <div className="flex items-center justify-between gap-2 w-full min-w-0">
                    <div
                      className={`w-8 h-8 rounded-[11px] ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border} shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]`}
                    >
                      <CategoryIcon visualKey={theme.visualKey} className="w-4 h-4" />
                    </div>
                    <div className="text-right min-w-0">
                      <div className="text-[14px] sm:text-[15px] font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-tight">
                        {cat.count.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10px] font-normal text-[var(--macos-text-secondary)] leading-tight">
                        {t('รายการ', 'items')}
                      </div>
                    </div>
                  </div>
                  <h4 className="text-[12px] sm:text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors leading-[1.35] line-clamp-2 break-words min-h-[2.6em]">
                    {cat.name}
                  </h4>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Row 2: On mobile, children join root flex order so Backorder KPI + Quick Actions appear first */}
      <div className="contents lg:order-2 lg:flex-1 lg:min-h-[340px] lg:grid lg:grid-cols-12 lg:gap-3.5 lg:items-stretch">
        {/* Column 1: Recent Activity */}
        <section className="order-3 shrink-0 lg:order-1 lg:col-span-4 lg:shrink lg:min-h-0 lg:h-full macos-panel p-3 sm:p-4 flex flex-col min-w-0 rounded-[18px] sm:rounded-[20px]">
          <div className="shrink-0 pb-2 sm:pb-2.5 border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] shrink-0">
                <Activity className="w-3.5 h-3.5 shrink-0" />
              </div>
              <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                {t('กิจกรรมล่าสุด', 'Recent Activity')}
              </h3>
              {unreadNotifications > 0 && (
                <span className="text-[11px] font-bold text-[#FF3B30] dark:text-[#FF453A] tabular-nums shrink-0">
                  ({unreadNotifications > 99 ? '99+' : unreadNotifications})
                </span>
              )}
            </div>
            {onOpenNotifications && (
              <button
                type="button"
                onClick={() => onOpenNotifications()}
                className="text-[11px] font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline shrink-0 cursor-pointer py-0.5 px-1.5 rounded-lg hover:bg-[#007AFF]/8 transition-colors"
              >
                {t('ดูทั้งหมด', 'View all')}
              </button>
            )}
          </div>

          <div className="lg:flex-1 lg:min-h-0 max-h-[360px] lg:max-h-none divide-y divide-[var(--macos-hairline-subtle)] overflow-y-auto scroll-touch pt-1 pr-1">
            {recentActivities.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center px-4">
                <Bell className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366] mb-2" />
                <p className="text-xs font-medium text-[var(--macos-text-secondary)]">
                  {t('ยังไม่มีกิจกรรมล่าสุด', 'No recent activity yet')}
                </p>
              </div>
            ) : (
              recentActivities.map((item) => {
                const isRead = currentUserKey
                  ? item.readBy.some((r) => r.trim().toLowerCase() === currentUserKey)
                  : true;
                const hideSuperAdminActor = isSuperAdminNotificationActor(
                  item.actor,
                  users,
                  onlineUsers,
                  currentUser
                );
                const actorDisplayName = resolveNotificationActorName(
                  item.actor,
                  users,
                  onlineUsers,
                  currentUser
                );
                const resolvedMessage = formatNotificationMessageWithActorName(
                  item.message,
                  item.actor,
                  actorDisplayName
                );
                const displayMessage = hideSuperAdminActor
                  ? stripLeadingActorFromMessage(resolvedMessage, item.actor, actorDisplayName)
                  : resolvedMessage;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onSelectActivity
                        ? onSelectActivity(item.id)
                        : onOpenNotifications?.(item.id)
                    }
                    className="w-full text-left py-2.5 px-2 flex items-start gap-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] rounded-xl transition-colors cursor-pointer group"
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${getActivityIconTone(item.category)}`}
                    >
                      {renderActivityIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors leading-tight truncate">
                          {item.title}
                        </span>
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-[11.5px] text-[var(--macos-text-secondary)] leading-relaxed line-clamp-2 break-words">
                        {displayMessage}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--macos-text-secondary)] opacity-85 tabular-nums">
                        {!hideSuperAdminActor && (
                          <>
                            <span className="font-medium text-[#1D1D1F] dark:text-[#E5E5EA]">
                              {actorDisplayName}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="shrink-0">
                          {formatNotificationTimestamp(item.createdAt, lang, false)}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-3.5 h-3.5 text-[var(--macos-text-secondary)]/55 group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] shrink-0 self-center transition-colors"
                    />
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Column 2: Backorder KPI + Quick Shortcuts (first on mobile) */}
        <div className="order-1 shrink-0 lg:order-2 lg:col-span-3 lg:shrink lg:min-h-0 lg:h-full flex flex-col gap-2.5 sm:gap-3 min-w-0">
          {/* Backorder Records KPI Card */}
          <button
            type="button"
            onClick={() => onNavigate('backorder-records')}
            className="w-full text-left macos-panel p-3 sm:p-4 hover:bg-white/90 dark:hover:bg-white/[0.09] transition-all cursor-pointer flex items-center justify-between gap-3 min-w-0 rounded-[18px] sm:rounded-[20px] active:scale-[0.99] shrink-0"
          >
            <div className="space-y-0.5 sm:space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-[var(--macos-text-secondary)]">
                  {t('ยอดรายการค้างส่ง', 'Backorder Records')}
                </span>
                <span aria-hidden="true" className="text-[var(--macos-text-secondary)] text-[10px]">
                  ·
                </span>
                <span className="text-[11px] font-semibold text-amber-600 dark:text-[#FF9F0A] whitespace-nowrap">
                  {t('รอดำเนินการ', 'Pending')}
                </span>
              </div>
              <div className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-tight">
                {totalBackorders}{' '}
                <span className="text-xs font-normal text-[var(--macos-text-secondary)]">
                  {t('รายการ', 'items')}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#FF9500]/15 text-[#FF9500] dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A] flex items-center justify-center shrink-0 shadow-xs">
              <Truck className="w-5 h-5" />
            </div>
          </button>

          {/* Quick Actions Panel */}
          <section className="shrink-0 lg:flex-1 lg:min-h-0 macos-panel p-3 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3 min-w-0 rounded-[18px] sm:rounded-[20px]">
            <div className="space-y-2 sm:space-y-3">
              <div>
                <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {t('ทางลัดด่วน', 'Quick Actions')}
                </h3>
                <p className="text-[11px] text-[var(--macos-text-secondary)]">
                  {t('เมนูลัดสำหรับการทำงานประจำวัน', 'Shortcuts for daily operations')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('quotation')}
                className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-[14px] macos-nav-active hover:brightness-105 text-white text-xs font-semibold transition-all active:scale-[0.985] cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>

              <div className="rounded-[15px] bg-black/[0.03] dark:bg-white/[0.045] border border-[var(--macos-hairline-subtle)] divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
                    <span className="truncate">{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--macos-text-secondary)] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('history')}
                  className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Clock className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
                    <span className="truncate">{t('ประวัติใบเสนอราคา', 'Quotation History')}</span>
                  </span>
                  <span className="text-[11.5px] text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                    {quotationsCount} {t('ใบ', 'quotes')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('customers')}
                  className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users className="w-4 h-4 text-[#34C759] dark:text-[#30D158] shrink-0" />
                    <span className="truncate">{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                  </span>
                  <span className="text-[11.5px] text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                    {customersCount} {t('ราย', 'customers')}
                  </span>
                </button>
              </div>
            </div>

            <div className="hidden lg:flex items-center justify-between pt-2.5 border-t border-[var(--macos-hairline-subtle)] text-[11px] text-[var(--macos-text-secondary)] tabular-nums">
              <span>{t('สินค้าทั้งหมดในระบบ', 'Total catalog')}</span>
              <span className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {totalProducts.toLocaleString('en-US')} {t('รายการ', 'items')}
              </span>
            </div>
          </section>
        </div>

        {/* Column 3: Latest Quotations & Backorders (replaces duplicate category share chart) */}
        <section className="order-4 shrink-0 lg:order-3 lg:col-span-5 lg:shrink lg:min-h-0 lg:h-full macos-panel p-3 sm:p-4 flex flex-col min-w-0 rounded-[18px] sm:rounded-[20px]">
          <div className="shrink-0 pb-2 sm:pb-2.5 border-b border-[var(--macos-hairline-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                  activeRecentTab === 'quotations'
                    ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#409CFF]'
                    : 'bg-[#FF9500]/15 text-[#FF9500] dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A]'
                }`}
              >
                {activeRecentTab === 'quotations' ? (
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Truck className="w-3.5 h-3.5 shrink-0" />
                )}
              </div>
              <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                {activeRecentTab === 'quotations'
                  ? t('ใบเสนอราคาล่าสุด', 'Latest Quotations')
                  : t('รายการค้างส่งล่าสุด', 'Latest Backorders')}
              </h3>
            </div>

            {canSeeBackorders ? (
              <div
                role="tablist"
                aria-label={t('เลือกรายการล่าสุด', 'Recent records tab')}
                className="flex items-center p-[2px] rounded-full bg-black/[0.05] dark:bg-white/[0.07] border border-[var(--macos-hairline-subtle)] gap-[2px] shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRecentTab === 'quotations'}
                  onClick={() => setRecentTab('quotations')}
                  className={`min-h-[30px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1 transition-all cursor-pointer ${
                    activeRecentTab === 'quotations'
                      ? 'bg-white/95 dark:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold shadow-xs'
                      : 'text-[var(--macos-text-secondary)] font-medium hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  <span>{t('ใบเสนอราคา', 'Quotes')}</span>
                  <span className="tabular-nums opacity-75">{quotationsCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRecentTab === 'backorders'}
                  onClick={() => setRecentTab('backorders')}
                  className={`min-h-[30px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1 transition-all cursor-pointer ${
                    activeRecentTab === 'backorders'
                      ? 'bg-white/95 dark:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold shadow-xs'
                      : 'text-[var(--macos-text-secondary)] font-medium hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  <span>{t('ค้างส่ง', 'Backorders')}</span>
                  <span className="tabular-nums opacity-75">{totalBackorders}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-[11px] font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline shrink-0 cursor-pointer py-0.5 px-1.5 rounded-lg hover:bg-[#007AFF]/8 transition-colors"
              >
                {t('ดูทั้งหมด', 'View all')}
              </button>
            )}
          </div>

          <div className="lg:flex-1 lg:min-h-0 max-h-[340px] lg:max-h-none divide-y divide-[var(--macos-hairline-subtle)] overflow-y-auto scroll-touch pt-1 pr-1">
            {activeRecentTab === 'quotations' ? (
              latestQuotations.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center text-center px-4">
                  <FileText className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366] mb-2" />
                  <p className="text-xs font-medium text-[var(--macos-text-secondary)]">
                    {t('ยังไม่มีใบเสนอราคาในระบบ', 'No quotations yet')}
                  </p>
                </div>
              ) : (
                latestQuotations.map((q) => (
                  <button
                    key={q.quoteNumber}
                    type="button"
                    onClick={() =>
                      onOpenQuotation ? onOpenQuotation(q.quoteNumber) : onNavigate('history')
                    }
                    className="w-full text-left py-2.5 px-2 flex items-center gap-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] rounded-xl transition-colors cursor-pointer group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#409CFF] flex items-center justify-center shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors truncate">
                          {q.customerName || '-'}
                          {q.customerBranch ? ` (${q.customerBranch})` : ''}
                        </span>
                        <span className="text-[12px] font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums shrink-0">
                          {formatPrice(q.grandTotal)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--macos-text-secondary)] tabular-nums mt-0.5">
                        <span className="font-mono-nums font-medium text-[#007AFF] dark:text-[#409CFF]">
                          {q.quoteNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{q.date}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {q.items.length} {t('รายการ', 'items')}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-3.5 h-3.5 text-[var(--macos-text-secondary)]/55 group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] shrink-0 transition-colors"
                    />
                  </button>
                ))
              )
            ) : latestBackorders.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center px-4">
                <Truck className="w-8 h-8 text-[#C7C7CC] dark:text-[#636366] mb-2" />
                <p className="text-xs font-medium text-[var(--macos-text-secondary)]">
                  {t('ยังไม่มีรายการค้างส่ง', 'No backorders yet')}
                </p>
              </div>
            ) : (
              latestBackorders.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    onOpenBackorder ? onOpenBackorder(b.id) : onNavigate('backorder-records')
                  }
                  className="w-full text-left py-2.5 px-2 flex items-center gap-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] rounded-xl transition-colors cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FF9500]/14 text-amber-700 dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A] flex items-center justify-center shrink-0">
                    <Truck className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors truncate">
                        {b.customerName || '-'}
                        {b.customerBranch ? ` (${b.customerBranch})` : ''}
                      </span>
                      <span className="text-[12px] font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums shrink-0">
                        {formatPrice(b.grandTotal)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--macos-text-secondary)] tabular-nums mt-0.5">
                      {b.poNumber && (
                        <>
                          <span className="font-mono-nums font-medium text-amber-700 dark:text-[#FF9F0A]">
                            {b.poNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{formatBackorderDateDisplay(b.date, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {b.items.length} {t('รายการ', 'items')}
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[var(--macos-text-secondary)]/55 group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] shrink-0 transition-colors"
                  />
                </button>
              ))
            )}
          </div>

          <div className="shrink-0 pt-2.5 mt-1 border-t border-[var(--macos-hairline-subtle)] flex items-center justify-between text-[11px]">
            <span className="text-[var(--macos-text-secondary)] tabular-nums">
              {activeRecentTab === 'quotations'
                ? t(
                    `แสดงล่าสุด ${latestQuotations.length} จาก ${quotationsCount} ใบ`,
                    `Showing ${latestQuotations.length} of ${quotationsCount}`
                  )
                : t(
                    `แสดงล่าสุด ${latestBackorders.length} จาก ${totalBackorders} รายการ`,
                    `Showing ${latestBackorders.length} of ${totalBackorders}`
                  )}
            </span>
            <button
              type="button"
              onClick={() =>
                onNavigate(activeRecentTab === 'quotations' ? 'history' : 'backorder-records')
              }
              className="font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>
                {activeRecentTab === 'quotations'
                  ? t('ดูประวัติทั้งหมด', 'All quotations')
                  : t('ดูค้างส่งทั้งหมด', 'All backorders')}
              </span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </section>
      </div>

      {/* Embedded Plain Footer */}
      <footer className="order-5 shrink-0 pt-0.5 text-[11px] text-[var(--macos-text-secondary)] text-center">
        {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
      </footer>
    </div>
  );
};
