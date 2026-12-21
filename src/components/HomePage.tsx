import React, { useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronRight,
  ClipboardList,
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
  notifications = [],
  users = [],
  onlineUsers = [],
  currentUser,
  unreadNotifications = 0,
  onNavigate,
  onSelectCategory,
  onOpenNotifications,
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

  return (
    <div className="flex-1 min-h-0 overflow-y-auto scroll-touch flex flex-col gap-4 pb-6 w-full max-w-full overflow-x-hidden">
      {/* Row 1: macOS Category Cards Section */}
      <section className="shrink-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF]">
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            </div>
            <h3 className="text-sm sm:text-base font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('ประเภทสินค้าหลัก', 'Main Product Categories')}
            </h3>
            <span className="text-[11px] font-semibold text-[var(--macos-text-secondary)] tabular-nums hidden sm:inline">
              ({categoryCards.length} {t('หมวดหมู่', 'categories')})
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline flex items-center gap-1 shrink-0 cursor-pointer py-1 px-2 rounded-full hover:bg-[#007AFF]/8 transition-colors"
          >
            <span>{t('ดูสินค้าทั้งหมด', 'View all')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Category Cards Grid with continuous macOS continuous corners, vibrant tints, and unclipped text */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5 sm:gap-3">
          {categoryCards.map((cat) => {
            const theme = getCategoryVisualTheme(cat.name, cat.codes);

            return (
              <button
                key={cat.key}
                type="button"
                data-visual-key={theme.visualKey}
                onClick={() => onSelectCategory(cat.key)}
                className="w-full text-left macos-panel p-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.04] transition-all duration-150 cursor-pointer group flex flex-col justify-between gap-2.5 min-w-0 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:shadow-md hover:scale-[1.01] active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2 w-full min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border} shadow-xs`}
                  >
                    <CategoryIcon visualKey={theme.visualKey} className="w-4 h-4" />
                  </div>
                  {cat.codes && cat.codes.length > 0 && (
                    <span
                      title={cat.codes.join(', ')}
                      className="text-[10px] font-mono-nums font-semibold px-2 py-0.5 rounded-full bg-[#F2F2F7] dark:bg-[#323236] text-[var(--macos-text-secondary)] border border-[var(--macos-hairline)] truncate max-w-[calc(100%-2.75rem)] text-right"
                    >
                      {cat.codes.slice(0, 2).join(', ')}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 flex flex-col justify-end">
                  <h4 className="text-[12.5px] sm:text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors leading-snug line-clamp-2 break-words min-h-[2.4em]">
                    {cat.name}
                  </h4>
                  <div className="flex items-baseline gap-1 mt-1 text-[var(--macos-text-secondary)]">
                    <span className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-none">
                      {cat.count.toLocaleString('en-US')}
                    </span>
                    <span className="text-[11px] font-normal">
                      {t('รายการ', 'items')}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Row 2: macOS 3-Column Bento Grid: Recent Activity, Quick Shortcuts, Category Share */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-4">
        {/* Column 1: Recent Activity (macOS Notification Inset List) */}
        <section className="md:col-span-1 lg:col-span-4 macos-panel p-3.5 sm:p-4 flex flex-col min-w-0 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="shrink-0 pb-2.5 border-b border-[var(--macos-hairline-subtle)] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF]">
                <Activity className="w-3.5 h-3.5 shrink-0" />
              </div>
              <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                {t('กิจกรรมล่าสุด', 'Recent Activity')}
              </h3>
              {unreadNotifications > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#FF3B30]/12 text-[#FF3B30] dark:bg-[#FF453A]/18 dark:text-[#FF453A] text-[10px] font-bold tabular-nums shrink-0">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </div>
            {onOpenNotifications && (
              <button
                type="button"
                onClick={() => onOpenNotifications()}
                className="text-[11px] font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:underline shrink-0 cursor-pointer py-0.5 px-1.5 rounded-full hover:bg-[#007AFF]/8 transition-colors"
              >
                {t('ดูทั้งหมด', 'View all')}
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--macos-hairline-subtle)] max-h-[380px] overflow-y-auto scroll-touch pt-1 pr-0.5">
            {recentActivities.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center px-4">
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
                    onClick={() => onOpenNotifications?.(item.id)}
                    className="w-full text-left py-2.5 px-2 flex items-start gap-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] rounded-xl transition-colors cursor-pointer group"
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${getActivityIconTone(item.category)}`}
                    >
                      {renderActivityIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors leading-tight">
                          {item.title}
                        </span>
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-[12px] text-[var(--macos-text-secondary)] leading-relaxed line-clamp-2 break-words">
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
        <div className="md:col-span-1 lg:col-span-3 flex flex-col gap-3.5 min-w-0">
          {/* Backorder Records KPI Card */}
          <button
            type="button"
            onClick={() => onNavigate('backorder-records')}
            className="w-full text-left macos-panel p-4 hover:bg-black/[0.015] dark:hover:bg-white/[0.03] transition-all cursor-pointer flex items-center justify-between gap-3 min-w-0 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:shadow-md hover:scale-[1.01] active:scale-[0.99]"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-[var(--macos-text-secondary)]">
                  {t('ยอดรายการค้างส่ง', 'Backorder Records')}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FF9500]/15 dark:bg-[#FF9F0A]/20 text-amber-700 dark:text-[#FF9F0A] whitespace-nowrap">
                  {t('รอดำเนินการ', 'Pending')}
                </span>
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-tight">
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
          <section className="flex-1 macos-panel p-3.5 sm:p-4 flex flex-col justify-between gap-3 min-w-0 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
            <div className="space-y-2.5">
              <div>
                <h3 className="text-sm font-bold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {t('ทางลัดด่วน', 'Quick Actions')}
                </h3>
                <p className="text-[11px] text-[var(--macos-text-secondary)]">
                  {t('เมนูลัดสำหรับการทำงานประจำวัน', 'Shortcuts for daily operations')}
                </p>
              </div>

              <div className="space-y-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onNavigate('quotation')}
                  className="w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-full bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white text-xs font-semibold shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28),0_2px_8px_rgba(0,122,255,0.25)] transition-all active:scale-[0.98] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>

                <div className="rounded-xl bg-[#F2F2F7]/75 dark:bg-[#1E1E22]/75 border border-[var(--macos-hairline)] divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="w-full min-h-[42px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Package className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
                      <span className="truncate">{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--macos-text-secondary)] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('backorder-records')}
                    className="w-full min-h-[42px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ClipboardList className="w-4 h-4 text-[#FF9500] dark:text-[#FF9F0A] shrink-0" />
                      <span className="truncate">{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#FF9500]/15 dark:bg-[#FF9F0A]/20 text-amber-800 dark:text-[#FF9F0A] text-[11px] font-bold tabular-nums shrink-0">
                      {totalBackorders}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('customers')}
                    className="w-full min-h-[42px] flex items-center justify-between px-3.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Users className="w-4 h-4 text-[#34C759] dark:text-[#30D158] shrink-0" />
                      <span className="truncate">{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                    </span>
                    <span className="text-[11px] text-[var(--macos-text-secondary)] tabular-nums shrink-0">
                      {customersCount} {t('ราย', 'customers')}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Column 3: Category Share Horizontal Bars (macOS Storage / System Settings Style) */}
        <section className="md:col-span-2 lg:col-span-5 macos-panel p-3.5 sm:p-4 flex flex-col min-w-0 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          <div className="shrink-0 pb-2.5 border-b border-[var(--macos-hairline-subtle)] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-[#007AFF]/12 dark:bg-[#0A84FF]/18 flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF]">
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

          {/* Segmented Top Proportional Bar (macOS System Storage Bar) */}
          <div className="pt-3 pb-2 shrink-0">
            <div className="w-full h-3 rounded-full bg-[#F2F2F7] dark:bg-[#323236] overflow-hidden flex p-0.5 gap-0.5 border border-[var(--macos-hairline)] shadow-inner">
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

          {/* Category List with full unclipped names, percentage pill, and smooth progress bars */}
          <div className="divide-y divide-[var(--macos-hairline-subtle)] max-h-[340px] overflow-y-auto scroll-touch pr-1">
            {categoryCards.map((cat) => {
              const pct = totalProducts > 0 ? Math.round((cat.count / totalProducts) * 100) : 0;
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => onSelectCategory(cat.key)}
                  className="w-full text-left py-2 px-1.5 rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors cursor-pointer group flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${theme.bg} ${theme.text}`}
                      >
                        <CategoryIcon visualKey={theme.visualKey} className="w-3 h-3" />
                      </span>
                      <span className="text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#007AFF] dark:group-hover:text-[#0A84FF] transition-colors break-words leading-tight">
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
                  <div className="w-full h-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#323236] overflow-hidden">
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
      <footer className="shrink-0 pt-2 pb-1 text-[11px] text-[var(--macos-text-secondary)] text-center">
        {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
      </footer>
    </div>
  );
};
