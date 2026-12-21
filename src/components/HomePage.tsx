import React, { useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  ClipboardList,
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
      return 'bg-[#0071E3]/10 text-[#0071E3] dark:bg-[#0A84FF]/15 dark:text-[#0A84FF]';
    case 'quotation':
      return 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300';
    case 'backorder':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-300';
    case 'customer':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300';
    case 'user':
      return 'bg-violet-500/15 text-violet-600 dark:text-violet-300';
    default:
      return 'bg-[#F2F2F7] text-[#6E6E73] dark:bg-[#3A3A3C] dark:text-[#D1D1D6]';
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
    <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden scroll-touch flex flex-col gap-3 pb-3 lg:pb-0 w-full max-w-full overflow-x-hidden">
      {/* Row 1: Compact Main Product Categories Grid (all 11 cards fit in 2 tight rows on desktop) */}
      <section className="shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2 min-w-0">
            <ShoppingBag className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0" />
            <span className="truncate">{t('ประเภทสินค้าหลัก', 'Main Product Categories')}</span>
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="text-[11px] font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{t('ดูสินค้าทั้งหมด', 'View all')}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2">
          {categoryCards.map((cat) => {
            const theme = getCategoryVisualTheme(cat.name, cat.codes);

            return (
              <button
                key={cat.key}
                type="button"
                data-visual-key={theme.visualKey}
                onClick={() => onSelectCategory(cat.key)}
                className="w-full text-left bg-white dark:bg-[#2C2C2E] border border-black/[0.12] dark:border-white/[0.08] rounded-xl px-2.5 py-2 shadow-sm hover:shadow-md hover:border-black/[0.20] dark:hover:border-white/[0.16] transition-all cursor-pointer group flex items-center gap-2 min-w-0"
              >
                <div
                  className={`w-8 h-8 rounded-lg ${theme.bg} ${theme.text} flex items-center justify-center shrink-0 border ${theme.border}`}
                >
                  <CategoryIcon visualKey={theme.visualKey} className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-[12px] font-bold text-[#1D1D1F] dark:text-white group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors leading-tight truncate">
                    {cat.name}
                  </h4>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-sm font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-none">
                      {cat.count.toLocaleString('en-US')}
                    </span>
                    <span className="text-[10px] text-[#6E6E73] dark:text-[#98989D] truncate">
                      {t('รายการ', 'items')}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Row 2: Flexible Full-Viewport 3-Column Bento Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 lg:flex-1 lg:min-h-0">
        {/* First: Recent Activity Card from Notifications (4 cols) */}
        <section className="md:col-span-1 lg:col-span-4 bg-white dark:bg-[#2C2C2E] border border-black/[0.12] dark:border-white/[0.08] rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col min-w-0 lg:min-h-0 overflow-hidden">
          <div className="shrink-0 pb-2 border-b border-black/[0.09] dark:border-white/[0.07] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0" />
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                {t('กิจกรรมล่าสุด', 'Recent Activity')}
              </h3>
              {unreadNotifications > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500/10 text-[#FF3B30] dark:text-[#FF453A] text-[10px] font-bold tabular-nums shrink-0">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </div>
            {onOpenNotifications && (
              <button
                type="button"
                onClick={() => onOpenNotifications()}
                className="text-[11px] font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline shrink-0 cursor-pointer"
              >
                {t('ดูทั้งหมด', 'View all')}
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-black/[0.05] dark:divide-white/[0.06] pt-1">
            {recentActivities.length === 0 ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4">
                <Bell className="w-7 h-7 text-[#C7C7CC] dark:text-[#636366] mb-1.5" />
                <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D]">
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
                    className="w-full text-left py-2.5 px-1.5 flex items-start gap-2.5 hover:bg-[#F5F5F7] dark:hover:bg-white/[0.05] rounded-lg transition-colors cursor-pointer"
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${getActivityIconTone(item.category)}`}
                    >
                      {renderActivityIcon(item.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          {item.title}
                        </span>
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-sky-500 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-[#6E6E73] dark:text-[#D1D1D6] truncate leading-snug mt-0.5">
                        {displayMessage}
                      </p>
                      <div className="flex items-center gap-1.5 text-[10px] text-[#86868B] dark:text-[#8E8E93] mt-0.5 tabular-nums truncate">
                        {!hideSuperAdminActor && (
                          <>
                            <span className="truncate font-medium text-[#86868B] dark:text-[#98989D]">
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

        {/* Second: Backorder KPI Card + Quick Actions (3 cols) */}
        <div className="md:col-span-1 lg:col-span-3 flex flex-col gap-3 min-w-0 lg:min-h-0">
          {/* Retained KPI Card: Backorder Records */}
          <button
            type="button"
            onClick={() => onNavigate('backorder-records')}
            className="w-full shrink-0 text-left bg-white dark:bg-[#2C2C2E] border border-black/[0.12] dark:border-white/[0.08] rounded-2xl p-3.5 sm:p-4 shadow-sm hover:shadow-md hover:border-black/[0.20] transition-all cursor-pointer flex items-center justify-between gap-3 min-w-0"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-[#6E6E73] dark:text-[#98989D]">
                  {t('ยอดรายการค้างส่ง', 'Backorder Records')}
                </span>
                <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                  · {t('รอดำเนินการ', 'Pending')}
                </span>
              </div>
              <div className="text-2xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums leading-tight">
                {totalBackorders}{' '}
                <span className="text-xs font-normal text-[#6E6E73] dark:text-[#98989D]">
                  {t('รายการ', 'items')}
                </span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
          </button>

          {/* Quick Actions Panel */}
          <section className="flex-1 min-h-0 bg-white dark:bg-[#2C2C2E] border border-black/[0.12] dark:border-white/[0.08] rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between gap-3 min-w-0 overflow-hidden">
            <div className="space-y-2.5 flex-1 flex flex-col min-h-0">
              <div className="shrink-0">
                <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {t('ทางลัดด่วน', 'Quick Actions')}
                </h3>
                <p className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  {t('เมนูลัดสำหรับการทำงานด่วน', 'Shortcuts for frequent operations')}
                </p>
              </div>

              <div className="flex-1 flex flex-col justify-start gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('quotation')}
                  className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t('+ สร้างใบเสนอราคาใหม่', '+ Create New Quotation')}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 rounded-xl border border-black/[0.12] dark:border-white/[0.10] bg-[#F5F5F7] dark:bg-white/[0.09] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0" />
                    <span className="truncate">{t('ดูรายการสินค้าทั้งหมด', 'View All Products')}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#6E6E73] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('backorder-records')}
                  className="w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 rounded-xl border border-black/[0.12] dark:border-white/[0.10] bg-[#F5F5F7] dark:bg-white/[0.09] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="truncate">{t('ข้อมูลค้างส่ง', 'Backorder Records')}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[11px] font-bold tabular-nums shrink-0">
                    {totalBackorders}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('customers')}
                  className="w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 rounded-xl border border-black/[0.12] dark:border-white/[0.10] bg-[#F5F5F7] dark:bg-white/[0.09] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">{t('ฐานข้อมูลลูกค้า', 'Customer Directory')}</span>
                  </span>
                  <span className="text-[11px] text-[#6E6E73] tabular-nums shrink-0">
                    {customersCount} {t('ราย', 'customers')}
                  </span>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Last: Category Share Horizontal Bars (5 cols) */}
        <section className="md:col-span-2 lg:col-span-5 bg-white dark:bg-[#2C2C2E] border border-black/[0.12] dark:border-white/[0.08] rounded-2xl p-3 sm:p-3.5 shadow-sm flex flex-col min-w-0 lg:min-h-0 overflow-hidden">
          <div className="shrink-0 pb-1.5 border-b border-black/[0.09] dark:border-white/[0.07]">
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('สัดส่วนจำนวนสินค้าแยกตามประเภท', 'Product Distribution by Category')}
            </h3>
            <p className="text-[11px] text-[#6E6E73] dark:text-[#98989D] truncate">
              {t('สัดส่วนเปอร์เซ็นต์เทียบกับจำนวนสินค้าทั้งหมด', 'Percentage share against total catalog')}
            </p>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden pt-1.5 flex flex-col gap-0.5">
            {categoryCards.map((cat) => {
              const pct = totalProducts > 0 ? Math.round((cat.count / totalProducts) * 100) : 0;
              const theme = getCategoryVisualTheme(cat.name, cat.codes);

              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => onSelectCategory(cat.key)}
                  className="w-full flex-1 min-h-[26px] text-left px-1.5 rounded-lg hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] transition-colors cursor-pointer group flex flex-col justify-center gap-0.5"
                >
                  <div className="flex items-center justify-between text-[11px] gap-2 leading-none">
                    <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] truncate flex items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center w-4 h-4 rounded ${theme.bg} ${theme.text} shrink-0`}
                      >
                        <CategoryIcon visualKey={theme.visualKey} className="w-2.5 h-2.5" />
                      </span>
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7] shrink-0">
                      {cat.count.toLocaleString('en-US')} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#3A3A3C] overflow-hidden shrink-0">
                    <div
                      className={`h-full rounded-full ${theme.bar} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Embedded Plain Footer outside all cards */}
      <footer className="shrink-0 pt-1 pb-0.5 text-[11px] text-[#86868B] dark:text-[#8E8E93] text-center">
        {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
      </footer>
    </div>
  );
};
