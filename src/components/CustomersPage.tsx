import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FilePlus2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { PaginationBar } from './PaginationBar';
import { SwipeableRow } from './SwipeableRow';
import { getPaymentTermLabel } from '../shared/i18n';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { paginateItems } from '../shared/pagination';
import { normalizePaymentTermValue } from '../shared/quotationMath';
import { sortCustomers, type CustomerSortMode } from '../shared/customerUtils';
import type { NotificationFocusTarget } from '../shared/notificationHelpers';
import type { Customer, UserRole } from '../shared/types';
import { useBackHandler } from '../hooks/useBackHandler';

interface CustomersPageProps {
  customers: Customer[];
  userRole: UserRole;
  focusTarget?: NotificationFocusTarget | null;
  onSaveCustomer: (customer: Partial<Customer>) => Promise<void>;
  onDeleteCustomer: (customer: Customer) => void;
  onStartQuoteForCustomer: (customer: Customer) => void;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  userRole,
  focusTarget = null,
  onSaveCustomer,
  onDeleteCustomer,
  onStartQuoteForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortMode, setSortMode] = useState<CustomerSortMode>(() => {
    try {
      return (localStorage.getItem('sskCustomerSortMode') as CustomerSortMode) || 'code';
    } catch {
      return 'code';
    }
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const lastHandledFocusNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focusTarget || focusTarget.page !== 'customers') return;
    if (lastHandledFocusNonceRef.current === focusTarget.nonce) return;
    lastHandledFocusNonceRef.current = focusTarget.nonce;
    setCurrentPage(1);
    const nextSearch = (focusTarget.searchQuery ?? '').trim();
    if (nextSearch) {
      setSearchQuery(nextSearch);
    }
    if (focusTarget.openDetail !== false && focusTarget.targetId) {
      const targetIdLower = focusTarget.targetId.trim().toLowerCase();
      const matched = customers.find(
        (c) =>
          c.id.trim().toLowerCase() === targetIdLower ||
          c.code.trim().toLowerCase() === targetIdLower
      );
      if (matched) {
        setDetailCustomer(matched);
      }
    }
  }, [focusTarget, customers]);

  useBackHandler(Boolean(detailCustomer), () => setDetailCustomer(null));
  useBackHandler(formOpen, () => setFormOpen(false));

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [address, setAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [phone, setPhone] = useState('');
  const [shipping, setShipping] = useState('');
  const [paymentTerm, setPaymentTerm] = useState('30');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const formDialogRef = useRef<HTMLDivElement | null>(null);
  const canDelete = userRole === 'Super Admin' || userRole === 'Admin';

  const sortedCustomers = useMemo(() => {
    return sortCustomers(customers, sortMode);
  }, [customers, sortMode]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filtered = useMemo(() => {
    const kw = deferredSearchQuery.toLowerCase().trim();
    if (!kw) return sortedCustomers;
    return sortedCustomers.filter(
      (c) =>
        c.code.toLowerCase().includes(kw) ||
        c.name.toLowerCase().includes(kw) ||
        (c.branch || '').toLowerCase().includes(kw) ||
        c.phone.toLowerCase().includes(kw) ||
        c.taxId.toLowerCase().includes(kw)
    );
  }, [sortedCustomers, deferredSearchQuery]);

  const { pageItems, safePage, totalPages, totalItems, startItem, endItem } = useMemo(
    () => paginateItems(filtered, currentPage),
    [filtered, currentPage]
  );

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  };

  useEffect(() => {
    if (!formOpen && !detailCustomer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeDialog = formOpen ? formDialogRef.current : detailDialogRef.current;
      if (activeDialog && !isTopmostDialog(activeDialog)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (formOpen) setFormOpen(false);
        else setDetailCustomer(null);
      } else if (detailCustomer && !formOpen && shouldTriggerDialogEnter(e)) {
        e.preventDefault();
        e.stopPropagation();
        setDetailCustomer(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [formOpen, detailCustomer]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const openAdd = () => {
    setEditing(null);
    setCode('');
    setName('');
    setBranch('');
    setAddress('');
    setTaxId('');
    setPhone('');
    setShipping('');
    setPaymentTerm('30');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setCode(c.code);
    setName(c.name);
    setBranch(c.branch || '');
    setAddress(c.address);
    setTaxId(c.taxId);
    setPhone(c.phone);
    setShipping(c.shipping);
    setPaymentTerm(normalizePaymentTermValue(c.paymentTerm));
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !code.trim()) return;
    setSaving(true);
    try {
      await onSaveCustomer({
        id: editing?.id,
        code: code.trim(),
        name: name.trim(),
        branch: branch.trim(),
        address: address.trim(),
        taxId: taxId.trim(),
        phone: phone.trim(),
        shipping: shipping.trim(),
        paymentTerm: normalizePaymentTermValue(paymentTerm),
      });
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
            {t('ฐานข้อมูลลูกค้า', 'Customer Directory')}
          </h2>
          <p className="text-[11px] sm:text-sm text-[var(--macos-text-secondary)] tabular-nums">
            {t(
              `ทั้งหมด ${customers.length.toLocaleString('en-US')} รายชื่อ`,
              `${customers.length.toLocaleString('en-US')} customers`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="shrink-0 min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold macos-nav-active hover:brightness-105 text-white transition-all whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t('เพิ่มลูกค้า', 'Add Customer')}</span>
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 relative">
        <Search className="w-4 h-4 text-[var(--macos-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
        <input
          ref={searchInputRef}
          type="text"
          data-search-input="true"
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
            'ค้นหารหัสลูกค้า, ชื่อร้าน, สาขา, เบอร์โทร หรือเลขผู้เสียภาษี...',
            'Search by customer code, company name, branch, phone, or tax ID...'
          )}
          className="w-full min-h-[40px] sm:min-h-[42px] macos-glass-btn rounded-full pl-10 pr-10 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF] transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCurrentPage(1);
              searchInputRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* List */}
      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2">
            <Users className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm font-medium text-[var(--macos-text-secondary)]">
              {t('ไม่พบข้อมูลลูกค้า', 'No customers found')}
            </p>
          </div>
        ) : (
          <>
            <div
              ref={desktopScrollRef}
              className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto scroll-touch"
            >
              <table className="w-full min-w-[880px] text-left border-collapse text-sm">
                <thead className="macos-table-sticky-head">
                  <tr className="text-xs font-semibold text-center">
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('รหัสลูกค้า', 'Customer Code')}</th>
                    <th className="px-2.5 py-3 text-center min-w-[200px]">{t('ชื่อลูกค้า', 'Customer Name')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('สาขา', 'Branch')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('เลขผู้เสียภาษี', 'Tax ID')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('ชำระเงิน', 'Terms')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                  {pageItems.map((c, rowIdx) => {
                    const isRowSelected = detailCustomer?.id === c.id;
                    return (
                    <tr
                      key={c.id}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      tabIndex={0}
                      aria-selected={isRowSelected}
                      data-selected={isRowSelected ? 'true' : 'false'}
                      onKeyDown={(e) => {
                        if (isImeComposingEvent(e)) return;
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (rowIdx < pageItems.length - 1) focusRow(rowIdx + 1);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (rowIdx === 0) searchInputRef.current?.focus();
                          else focusRow(rowIdx - 1);
                        } else if (e.key === 'ArrowLeft') {
                          if (safePage > 1) {
                            e.preventDefault();
                            handlePageChange(safePage - 1);
                            requestAnimationFrame(() => focusRow(0));
                          }
                        } else if (e.key === 'ArrowRight') {
                          if (safePage < totalPages) {
                            e.preventDefault();
                            handlePageChange(safePage + 1);
                            requestAnimationFrame(() => focusRow(0));
                          }
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          setDetailCustomer(c);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          searchInputRef.current?.focus();
                        }
                      }}
                      onClick={() => setDetailCustomer(c)}
                      className={`cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:bg-[var(--macos-row-selected-bg)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--macos-accent)] ${
                        isRowSelected ? 'macos-row-selected' : ''
                      }`}
                    >
                      <td className="px-2.5 py-3 font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] whitespace-nowrap">
                        {c.code}
                      </td>
                      <td className="px-2.5 py-3 min-w-[180px] max-w-[260px]">
                        <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate" title={c.name}>
                          {c.name}
                        </div>
                        <div className="text-xs text-[var(--macos-text-secondary)] truncate" title={c.address || ''}>
                          {c.address || '-'}
                        </div>
                      </td>
                      <td className="px-2.5 py-3 text-xs text-[#1D1D1F]/85 dark:text-[#D1D1D6] max-w-[140px] truncate" title={c.branch || ''}>
                        {c.branch || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs text-[#1D1D1F]/85 dark:text-[#D1D1D6] max-w-[155px] truncate tabular-nums" title={c.phone || ''}>
                        {c.phone || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs font-mono-nums text-[var(--macos-text-secondary)] whitespace-nowrap">
                        {c.taxId || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs text-[var(--macos-text-secondary)] max-w-[115px] truncate" title={c.shipping || ''}>
                        {c.shipping || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-center text-xs font-semibold text-[#1D1D1F]/85 dark:text-[#D1D1D6] whitespace-nowrap">
                        {getPaymentTermLabel(c.paymentTerm, lang)}
                      </td>
                      <td className="px-2 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartQuoteForCustomer(c);
                            }}
                            aria-label={t(`สร้างใบเสนอราคาให้ ${c.name}`, `Create quotation for ${c.name}`)}
                            className="p-1.5 rounded-full text-[#34C759] dark:text-[#30D158] hover:bg-[#34C759]/10 dark:hover:bg-[#30D158]/18"
                          >
                            <FilePlus2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(c);
                            }}
                            aria-label={t(`แก้ไขลูกค้า ${c.name}`, `Edit customer ${c.name}`)}
                            className="p-1.5 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteCustomer(c);
                              }}
                              aria-label={t(`ลบลูกค้า ${c.name}`, `Delete customer ${c.name}`)}
                              className="p-1.5 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/10 dark:hover:bg-[#FF453A]/18"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (swipe-to-reveal actions only; tap card to open details) */}
            <div
              ref={mobileScrollRef}
              className="md:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]"
            >
              {pageItems.map((c) => (
                <SwipeableRow
                  key={c.id}
                  actions={[
                    {
                      label: t('เสนอราคา', 'Quote'),
                      icon: <FilePlus2 className="w-4 h-4" />,
                      tone: 'neutral',
                      onClick: () => onStartQuoteForCustomer(c),
                    },
                    {
                      label: t('แก้ไข', 'Edit'),
                      icon: <Pencil className="w-4 h-4" />,
                      tone: 'primary',
                      onClick: () => openEdit(c),
                    },
                    ...(canDelete
                      ? [
                          {
                            label: t('ลบ', 'Delete'),
                            icon: <Trash2 className="w-4 h-4" />,
                            tone: 'danger' as const,
                            onClick: () => onDeleteCustomer(c),
                          },
                        ]
                      : []),
                  ]}
                >
                  <div
                    onClick={() => setDetailCustomer(c)}
                    className="cursor-pointer p-3.5 space-y-1.5 bg-[var(--macos-surface)] hover:bg-black/[0.025] dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                        {c.code}
                      </span>
                      <span className="text-xs font-semibold text-[var(--macos-text-secondary)] shrink-0">
                        {getPaymentTermLabel(c.paymentTerm, lang)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                      {c.name}
                    </div>
                    {c.branch && (
                      <div className="text-xs font-medium text-[#007AFF] dark:text-[#0A84FF] break-words">
                        {t('สาขา:', 'Branch:')} {c.branch}
                      </div>
                    )}
                    <div className="text-xs text-[var(--macos-text-secondary)] line-clamp-2 break-words">
                      {c.address || '-'}
                    </div>
                    <div className="text-xs text-[var(--macos-text-secondary)] tabular-nums break-words">
                      {t('โทร:', 'Tel:')} {c.phone || '-'}
                    </div>
                  </div>
                </SwipeableRow>
              ))}
            </div>
          </>
        )}

        <PaginationBar
          safePage={safePage}
          totalPages={totalPages}
          totalItems={totalItems}
          startItem={startItem}
          endItem={endItem}
          onPageChange={handlePageChange}
        />
      </div>

      {/* Customer Detail Modal */}
      {detailCustomer &&
        createPortal(
          <div
            ref={detailDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดลูกค้า', 'Customer Details')}
            onClick={() => setDetailCustomer(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-lg overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                    {detailCustomer.code || '-'}
                  </div>
                  <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {detailCustomer.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailCustomer(null)}
                  aria-label={t('ปิดรายละเอียดลูกค้า', 'Close customer details')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 p-4 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 overflow-y-auto overflow-x-hidden scroll-touch text-sm">
                <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                  <div className="px-3.5 py-2.5 min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                      {t('สาขา', 'Branch')}
                    </div>
                    <div className="text-[#1D1D1F] dark:text-[#F5F5F7] break-words font-medium leading-snug">
                      {detailCustomer.branch || '-'}
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                      {t('ที่อยู่', 'Address')}
                    </div>
                    <div className="text-[#1D1D1F] dark:text-[#F5F5F7] break-words leading-snug">
                      {detailCustomer.address || '-'}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline-subtle)]">
                    <div className="px-3.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('เบอร์โทรศัพท์', 'Phone')}
                      </div>
                      <div className="text-xs sm:text-sm font-medium tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                        {detailCustomer.phone || '-'}
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('เลขประจำตัวผู้เสียภาษี', 'Tax ID')}
                      </div>
                      <div className="text-xs sm:text-sm font-mono-nums font-medium text-[#1D1D1F] dark:text-[#F5F5F7] break-all">
                        {detailCustomer.taxId || '-'}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline-subtle)]">
                    <div className="px-3.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('การขนส่ง', 'Shipping Method')}
                      </div>
                      <div className="text-xs sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                        {detailCustomer.shipping || '-'}
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('เงื่อนไขชำระ', 'Payment Terms')}
                      </div>
                      <div className="text-xs sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                        {getPaymentTermLabel(detailCustomer.paymentTerm, lang)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="macos-modal-footer flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailCustomer(null)}
                    className="macos-btn-secondary flex-1 sm:flex-none"
                  >
                    {t('ปิด', 'Close')}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailCustomer;
                        setDetailCustomer(null);
                        onDeleteCustomer(target);
                      }}
                      className="macos-btn-danger-soft flex-1 sm:flex-none"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('ลบ', 'Delete')}</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailCustomer;
                      setDetailCustomer(null);
                      openEdit(target);
                    }}
                    className="macos-btn-secondary flex-1 sm:flex-none"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('แก้ไข', 'Edit')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailCustomer;
                      setDetailCustomer(null);
                      onStartQuoteForCustomer(target);
                    }}
                    className="macos-btn-primary flex-1 sm:flex-none"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('สร้างใบเสนอราคา', 'Create Quotation')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Form Modal */}
      {formOpen &&
        createPortal(
          <div
            ref={formDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
          >
            <div className="macos-sheet w-full max-w-lg overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
                  {editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิดฟอร์มลูกค้า', 'Close customer form')}
                  className="macos-modal-close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="flex-1 min-h-0 p-4 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 space-y-3 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('รหัสลูกค้า', 'Customer Code')}
                        </label>
                        <input
                          type="text"
                          autoFocus
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          placeholder={t('เว้นว่างเพื่อสร้างอัตโนมัติ', 'Leave blank to auto-generate')}
                          className="w-full min-h-[34px] bg-transparent font-mono-nums text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('ชื่อลูกค้า / ร้านค้า *', 'Customer / Company Name *')}
                        </label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 min-w-0">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                        {t('สาขา', 'Branch')}
                      </label>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder={t('สำนักงานใหญ่ / ชื่อสาขา', 'Head Office / Branch Name')}
                        className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>
                    <div className="px-3.5 py-2.5 min-w-0">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                        {t('ที่อยู่', 'Address')}
                      </label>
                      <textarea
                        rows={2}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] resize-none focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline-subtle)] overflow-hidden">
                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('เลขประจำตัวผู้เสียภาษี', 'Tax ID')}
                        </label>
                        <input
                          type="text"
                          value={taxId}
                          onChange={(e) => setTaxId(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent font-mono-nums text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('เบอร์โทรศัพท์', 'Phone')}
                        </label>
                        <input
                          type="text"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent tabular-nums text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)]">
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('การขนส่ง', 'Shipping Method')}
                        </label>
                        <input
                          type="text"
                          value={shipping}
                          onChange={(e) => setShipping(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('เงื่อนไขชำระ', 'Payment Terms')}
                        </label>
                        <select
                          value={
                            ['เงินสด', '30', '60', '90'].includes(paymentTerm)
                              ? paymentTerm
                              : '30'
                          }
                          onChange={(e) => setPaymentTerm(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        >
                          <option value="เงินสด">{t('เงินสด', 'Cash')}</option>
                          <option value="30">{t('30 วัน', '30 Days')}</option>
                          <option value="60">{t('60 วัน', '60 Days')}</option>
                          <option value="90">{t('90 วัน', '90 Days')}</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="macos-modal-footer grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="macos-btn-secondary"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="macos-btn-primary"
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
