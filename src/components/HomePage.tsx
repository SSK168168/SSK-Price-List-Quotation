import React, { useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronRight,
  Clock,
  FileText,
  Info,
  Package,
  PieChart,
  ShoppingBag,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { CategoryIcon } from './CategoryIcon';
import { buildCategoryCards } from '../shared/categoryRules';
import { getCategoryVisualTheme } from '../shared/categoryVisuals';
import {
  formatNotificationMessageWithActorName,
  isSuperAdminNotificationActor,
  resolveNotificationActorName,
  stripLeadingActorFromMessage,
  type ActorNameSource,
} from '../shared/notificationHelpers';
import { formatNotificationTimestamp } from '../shared/syncDisplay';
import type {
  ActiveUserPresence,
  BackorderRecord,
  CategoryRuleItem,
  NotificationCategory,
  PageId,
  Product,
  RealtimeNotification,
  UserAccount,
  UserRole,
} from '../shared/types';

interface HomePageProps {
  products: Product[];
  backorders: BackorderRecord[];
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
  categoryRules,
  customersCount,
  quotationsCount,
  notifications = [],
  users = [],
  onlineUsers = [],
  currentUser,
  unreadNotifications = 0,
  onNavigate,
  onSelectCategory,
  onOpenNotifications,
  onSelectActivity,
}) => {
  const { lang, t } = useLanguage();

  const totalProducts = products.length;
  const categoryCards = useMemo(
    () => buildCategoryCards(categoryRules, products, lang),
    [categoryRules, products, lang]
  );

  const totalBackorders = backorders.length;
  const recentActivities = useMemo(() => notifications.slice(0, 10), [notifications]);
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
    <div className="flex-1 min-h-0 overflow-y-auto scroll-touch flex flex-col gap-3 sm:gap-3.5 pb-4 lg:pb-1 w-full max-w-full overflow-x-hidden">
      {/* Row 1: macOS Category Cards Section (7×2 balanced on xl desktop, zero orphan cards) */}
      <section className="shrink-0 space-y-2">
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

        {/* Balanced Category Cards Grid: fills full width evenly for both small counts (4) and 14 categories (7×2) */}
        <div className={`grid ${categoryGridCols} gap-2 sm:gap-2.5`}>
          {categoryCards.map((cat) => {
            const theme = getCategoryVisualTheme(cat.name, cat.codes);

            return (
              <button
                key={cat.key}
                type="button"
                title={cat.name}
                data-visual-key={theme.visualKey}
                onClick={() => onSelectCategory(cat.key)}
                className="w-full text-left macos-panel px-3 py-2.5 hover:-translate-y-[1px] hover:bg-white/95 dark:hover:bg-white/[0.06] hover:border-black/[0.12] dark:hover:border-white/[0.14] transition-[transform,background-color,border-color,box-shadow] duration-150 cursor-pointer group flex flex-col justify-between gap-2 min-w-0 rounded-[18px] overflow-hidden active:scale-[0.985]"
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
                <h4 className="text-[12px] sm:text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors leading-[1.35] line-clamp-2 break-words min-h-[2.7em]">
                  {cat.name}
                </h4>
              </button>
            );
          })}
        </div>
      </section>

      {/* Row 2: Equal-height Responsive 3-Column Bento Grid */}
      <div className="lg:flex-1 lg:min-h-[340px] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-3.5 items-stretch">
        {/* Column 1: Recent Activity */}
        <section className="md:col-span-1 lg:col-span-4 macos-panel p-3.5 sm:p-4 flex flex-col min-w-0 min-h-0 lg:h-full rounded-[20px]">
          <div className="shrink-0 pb-2.5 border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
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

          <div className="flex-1 min-h-0 max-h-[420px] lg:max-h-none divide-y divide-[var(--macos-hairline-subtle)] overflow-y-auto scroll-touch pt-1 pr-1">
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
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Column 2: Backorder KPI + Quick Shortcuts */}
        <div className="md:col-span-1 lg:col-span-3 flex flex-col gap-3 min-w-0 min-h-0 lg:h-full">
          {/* Backorder Records KPI Card */}
          <button
            type="button"
            onClick={() => onNavigate('backorder-records')}
            className="w-full text-left macos-panel p-3.5 sm:p-4 hover:bg-white/90 dark:hover:bg-white/[0.09] transition-all cursor-pointer flex items-center justify-between gap-3 min-w-0 rounded-[20px] active:scale-[0.99] shrink-0"
          >
            <div className="space-y-1 min-w-0">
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
              <div className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-tight">
                {totalBackorders}{' '}
                <span className="text-xs font-normal text-[var(--macos-text-secondary)]">
                  {t('รายการ', 'items')}
                </span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#FF9500]/15 text-[#FF9500] dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A] flex items-center justify-center shrink-0 shadow-xs">
              <Truck className="w-5 h-5" />
            </div>
          </button>

          {/* Quick Actions Panel */}
          <section className="flex-1 min-h-0 macos-panel p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-w-0 rounded-[20px]">
            <div className="space-y-3">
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

        {/* Column 3: Category Share Horizontal Bars */}
        <section className="md:col-span-2 lg:col-span-5 macos-panel p-3.5 sm:p-4 flex flex-col min-w-0 min-h-0 lg:h-full rounded-[20px]">
          <div className="shrink-0 pb-2.5 border-b border-[var(--macos-hairline-subtle)] space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] shrink-0">
                  <PieChart className="w-3.5 h-3.5 shrink-0" />
                </div>
                <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                  {t('สัดส่วนจำนวนสินค้าแยกตามประเภท', 'Product Distribution by Category')}
                </h3>
              </div>
              <span className="text-xs font-mono-nums font-bold text-[#007AFF] dark:text-[#0A84FF] tabular-nums shrink-0">
                {totalProducts.toLocaleString('en-US')} {t('รายการ', 'items')}
              </span>
            </div>
            <p className="text-[11px] text-[var(--macos-text-secondary)]">
              {t('สัดส่วนเปอร์เซ็นต์เทียบกับจำนวนสินค้าทั้งหมดในระบบ', 'Percentage share against total catalog in system')}
            </p>
          </div>

          {/* Segmented Top Proportional Bar */}
          <div className="pt-2.5 pb-2 shrink-0">
            <div className="w-full h-2.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden flex p-0.5 gap-0.5 border border-[var(--macos-hairline-subtle)]">
              {categoryCards.map((cat) => {
                const pct = totalProducts > 0 ? (cat.count / totalProducts) * 100 : 0;
                if (pct < 0.5) return null;
                const theme = getCategoryVisualTheme(cat.name, cat.codes);
                return (
                  <div
                    key={cat.key}
                    title={`${cat.name}: ${cat.count.toLocaleString()} (${Math.round(pct)}%)`}
                    className={`h-full first:rounded-l-full last:rounded-r-full ${theme.bar} transition-all duration-300`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>
          </div>

          {/* Category List */}
          <div className="flex-1 min-h-0 max-h-[320px] lg:max-h-none divide-y divide-[var(--macos-hairline-subtle)] overflow-y-auto scroll-touch pr-1">
            {categoryCards.map((cat) => {
              const pct = totalProducts > 0 ? Math.round((cat.count / totalProducts) * 100) : 0;
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => onSelectCategory(cat.key)}
                  className="w-full text-left py-2 px-1.5 rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors cursor-pointer group flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${theme.bg} ${theme.text}`}
                      >
                        <CategoryIcon visualKey={theme.visualKey} className="w-3 h-3" />
                      </span>
                      <span className="text-[12px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors truncate leading-tight">
                        {cat.name}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1 text-[11px] font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] shrink-0">
                      <span>{cat.count.toLocaleString('en-US')}</span>
                      <span className="text-[10px] font-normal text-[var(--macos-text-secondary)]">
                        ({pct}%)
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${theme.bar} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, 1.5)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Embedded Plain Footer */}
      <footer className="shrink-0 pt-0.5 text-[11px] text-[var(--macos-text-secondary)] text-center">
        {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
      </footer>
    </div>
  );
};
