import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  FilePlus2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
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
import {
  OWNER_FILTER_ALL,
  OWNER_FILTER_UNASSIGNED,
  buildCustomerOwnerFilterOptions,
  filterCustomersByOwner,
  filterCustomersBySearch,
  isOwnerFilterActive,
  isOwnerFilterEmptyState,
  resolveSelectedOwnerOption,
  type CustomerOwnerFilterValue,
} from '../shared/customerOwnerFilter';
import { canAssignCustomerOwners } from '../shared/ownershipRules';
import type { CustomerQuotationSyncMode } from '../shared/customerQuotationSync';
import type { NotificationFocusTarget } from '../shared/notificationHelpers';
import type { AssignableUserOption, Customer, UserRole } from '../shared/types';
import { useBackHandler } from '../hooks/useBackHandler';

interface CustomersPageProps {
  customers: Customer[];
  userRole: UserRole;
  currentUsername?: string;
  assignableUsers?: AssignableUserOption[];
  focusTarget?: NotificationFocusTarget | null;
  onSaveCustomer: (
    customer: Partial<Customer>,
    options?: { syncQuotationsMode?: CustomerQuotationSyncMode }
  ) => Promise<void>;
  onDeleteCustomer: (customer: Customer) => void;
  onBulkAssignOwner?: (customerIds: string[], ownerUsername: string) => Promise<void>;
  onStartQuoteForCustomer: (customer: Customer) => void;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  userRole,
  currentUsername = '',
  assignableUsers = [],
  focusTarget = null,
  onSaveCustomer,
  onDeleteCustomer,
  onBulkAssignOwner,
  onStartQuoteForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<CustomerOwnerFilterValue>(OWNER_FILTER_ALL);
  const [ownerDropdownOpen, setOwnerDropdownOpen] = useState(false);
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
  const [ownerUsername, setOwnerUsername] = useState('');
  const [syncQuotationsEnabled, setSyncQuotationsEnabled] = useState(true);
  const [syncQuotationsMode, setSyncQuotationsMode] =
    useState<'fill_and_changed' | 'overwrite'>('fill_and_changed');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOwnerUsername, setBulkOwnerUsername] = useState('');
  const [bulkAssigning, setBulkAssigning] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const ownerFilterRef = useRef<HTMLDivElement | null>(null);
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const formDialogRef = useRef<HTMLDivElement | null>(null);
  const canDelete = userRole === 'Super Admin' || userRole === 'Admin';
  const canAssignOwner = canAssignCustomerOwners(userRole);
  const canBulkAssign = canAssignOwner && Boolean(onBulkAssignOwner);
  const effectiveOwnerFilter = canAssignOwner ? ownerFilter : OWNER_FILTER_ALL;

  const activeAssignableUsers = useMemo(
    () => assignableUsers.filter((u) => u.status !== 'Inactive'),
    [assignableUsers]
  );

  const editAssignableUsers = useMemo(() => {
    const currentKey = String(ownerUsername || '').trim().toLowerCase();
    if (!currentKey) return activeAssignableUsers;
    if (activeAssignableUsers.some((u) => u.username.trim().toLowerCase() === currentKey)) {
      return activeAssignableUsers;
    }
    const existingInactive = assignableUsers.find(
      (u) => u.username.trim().toLowerCase() === currentKey
    );
    return existingInactive ? [...activeAssignableUsers, existingInactive] : activeAssignableUsers;
  }, [activeAssignableUsers, assignableUsers, ownerUsername]);

  const resolveOwnerDisplay = (rawOwner?: string) => {
    const clean = String(rawOwner || '').trim();
    if (!clean) return '';
    const match = assignableUsers.find(
      (u) => u.username.trim().toLowerCase() === clean.toLowerCase()
    );
    return match?.name?.trim() ? `${match.name.trim()} (${match.username})` : clean;
  };

  useEffect(() => {
    setOwnerFilter(OWNER_FILTER_ALL);
    setOwnerDropdownOpen(false);
    setSelectedIds([]);
    setCurrentPage(1);
  }, [currentUsername, userRole]);

  useEffect(() => {
    if (!ownerDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (ownerFilterRef.current && !ownerFilterRef.current.contains(e.target as Node)) {
        setOwnerDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOwnerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [ownerDropdownOpen]);

  const ownerFilterOptions = useMemo(() => {
    if (!canAssignOwner) return [];
    return buildCustomerOwnerFilterOptions(customers, assignableUsers);
  }, [canAssignOwner, customers, assignableUsers]);

  const selectedOwnerOption = useMemo(() => {
    if (!canAssignOwner) return null;
    return resolveSelectedOwnerOption(ownerFilterOptions, effectiveOwnerFilter, assignableUsers);
  }, [canAssignOwner, ownerFilterOptions, effectiveOwnerFilter, assignableUsers]);

  const sortedCustomers = useMemo(() => {
    return sortCustomers(customers, sortMode);
  }, [customers, sortMode]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const ownerFiltered = useMemo(
    () => filterCustomersByOwner(sortedCustomers, effectiveOwnerFilter),
    [sortedCustomers, effectiveOwnerFilter]
  );

  const filtered = useMemo(
    () => filterCustomersBySearch(ownerFiltered, deferredSearchQuery),
    [ownerFiltered, deferredSearchQuery]
  );

  useEffect(() => {
    if (selectedIds.length === 0) return;
    const valid = new Set(ownerFiltered.map((c) => c.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [ownerFiltered, selectedIds.length]);

  const { pageItems, safePage, totalPages, totalItems, startItem, endItem } = useMemo(
    () => paginateItems(filtered, currentPage),
    [filtered, currentPage]
  );

  const handleOwnerFilterChange = (nextFilter: CustomerOwnerFilterValue) => {
    setOwnerFilter(nextFilter);
    setOwnerDropdownOpen(false);
    setCurrentPage(1);
    setSelectedIds([]);
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  };

  const hasActiveFilterOrSearch =
    isOwnerFilterActive(effectiveOwnerFilter) || Boolean(searchQuery.trim());

  const getOwnerOptionLabel = (opt: { kind: 'all' | 'unassigned' | 'user'; label: string }) => {
    if (opt.kind === 'all') return t('ทั้งหมด', 'All');
    if (opt.kind === 'unassigned') return t('ยังไม่ระบุ', 'Unassigned');
    return opt.label;
  };

  const activeOwnerTriggerLabel = selectedOwnerOption
    ? getOwnerOptionLabel(selectedOwnerOption)
    : t('ทั้งหมด', 'All');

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
    setOwnerUsername(canAssignOwner ? '' : currentUsername);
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
    setOwnerUsername(String(c.ownerUsername || '').trim());
    setSyncQuotationsEnabled(true);
    setSyncQuotationsMode('fill_and_changed');
    setFormOpen(true);
  };

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pageIds = useMemo(() => pageItems.map((c) => c.id), [pageItems]);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIdSet.has(id));

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return Array.from(next);
    });
  };

  const handleBulkAssignSubmit = async () => {
    if (!onBulkAssignOwner || selectedIds.length === 0 || !bulkOwnerUsername) return;
    setBulkAssigning(true);
    try {
      await onBulkAssignOwner(selectedIds, bulkOwnerUsername);
      setSelectedIds([]);
      setBulkOwnerUsername('');
    } finally {
      setBulkAssigning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !code.trim()) return;
    setSaving(true);
    try {
      await onSaveCustomer(
        {
          id: editing?.id,
          code: code.trim(),
          name: name.trim(),
          branch: branch.trim(),
          address: address.trim(),
          taxId: taxId.trim(),
          phone: phone.trim(),
          shipping: shipping.trim(),
          paymentTerm: normalizePaymentTermValue(paymentTerm),
          ...(canAssignOwner ? { ownerUsername: ownerUsername.trim() } : {}),
        },
        editing
          ? {
              syncQuotationsMode: syncQuotationsEnabled ? syncQuotationsMode : 'none',
            }
          : undefined
      );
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
          <p
            data-testid="customers-total-count"
            className="text-[11px] sm:text-sm text-[var(--macos-text-secondary)] tabular-nums"
          >
            {hasActiveFilterOrSearch
              ? t(
                  `แสดง ${filtered.length.toLocaleString('en-US')} จากทั้งหมด ${customers.length.toLocaleString('en-US')} รายชื่อ`,
                  `Showing ${filtered.length.toLocaleString('en-US')} of ${customers.length.toLocaleString('en-US')} customers`
                )
              : t(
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

      {/* Search & Owner Filter */}
      <div className="shrink-0 relative z-20 flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 min-w-0">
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
            className="w-full min-h-[44px] sm:min-h-[42px] macos-glass-btn rounded-full pl-10 pr-10 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCurrentPage(1);
                searchInputRef.current?.focus();
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
              aria-label={t('ล้างคำค้นหา', 'Clear search')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {canAssignOwner && (
          <div ref={ownerFilterRef} className="relative shrink-0 w-full sm:w-auto">
            <div
              className={`w-full sm:w-auto min-h-[44px] sm:min-h-[42px] flex items-center rounded-full macos-glass-btn transition-all ${
                isOwnerFilterActive(effectiveOwnerFilter)
                  ? 'border-[#007AFF]/45 dark:border-[#0A84FF]/55 bg-[#007AFF]/[0.08] dark:bg-[#0A84FF]/[0.16]'
                  : ''
              }`}
            >
              <button
                type="button"
                data-testid="owner-filter-trigger"
                aria-haspopup="listbox"
                aria-expanded={ownerDropdownOpen}
                aria-label={t(
                  `กรองตามผู้รับผิดชอบ: ${activeOwnerTriggerLabel}`,
                  `Filter by owner: ${activeOwnerTriggerLabel}`
                )}
                onClick={() => setOwnerDropdownOpen((prev) => !prev)}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[42px] inline-flex items-center justify-between sm:justify-start gap-1.5 pl-3.5 pr-2.5 py-1.5 text-sm sm:text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] rounded-full cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <UserCheck
                    className={`w-4 h-4 shrink-0 ${
                      isOwnerFilterActive(effectiveOwnerFilter)
                        ? 'text-[#007AFF] dark:text-[#0A84FF]'
                        : 'text-[var(--macos-text-secondary)]'
                    }`}
                  />
                  <span className="text-[var(--macos-text-secondary)] shrink-0">
                    {t('ผู้รับผิดชอบ:', 'Owner:')}
                  </span>
                  <span
                    className={`font-semibold truncate max-w-[180px] sm:max-w-[155px] ${
                      effectiveOwnerFilter === OWNER_FILTER_UNASSIGNED
                        ? 'text-[#FF9500] dark:text-[#FF9F0A]'
                        : isOwnerFilterActive(effectiveOwnerFilter)
                          ? 'text-[#007AFF] dark:text-[#0A84FF]'
                          : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                    }`}
                  >
                    {activeOwnerTriggerLabel}
                  </span>
                  {selectedOwnerOption?.inactive && (
                    <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-black/[0.08] dark:bg-white/[0.14] text-[var(--macos-text-secondary)]">
                      {t('ปิดใช้งาน', 'Disabled')}
                    </span>
                  )}
                </span>
                {!isOwnerFilterActive(effectiveOwnerFilter) && (
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--macos-text-secondary)] transition-transform ${
                      ownerDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </button>

              {isOwnerFilterActive(effectiveOwnerFilter) && (
                <button
                  type="button"
                  data-testid="owner-filter-clear"
                  onClick={() => handleOwnerFilterChange(OWNER_FILTER_ALL)}
                  aria-label={t('ล้างตัวกรองผู้รับผิดชอบ', 'Clear owner filter')}
                  className="shrink-0 w-9 h-9 sm:w-7 sm:h-7 mr-1.5 inline-flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.08] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {ownerDropdownOpen && (
              <div
                role="listbox"
                data-testid="owner-filter-menu"
                aria-label={t('เลือกผู้รับผิดชอบ', 'Select owner')}
                className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-full sm:w-72 max-h-[min(340px,55vh)] overflow-y-auto scroll-touch rounded-2xl border border-[var(--macos-hairline)] bg-[var(--macos-surface-solid)] shadow-xl p-1.5 z-40"
              >
                {ownerFilterOptions.map((opt, idx) => {
                  const isSelected =
                    opt.value === effectiveOwnerFilter ||
                    (opt.kind === 'user' &&
                      opt.username &&
                      opt.username.toLowerCase() === effectiveOwnerFilter.toLowerCase());
                  const showDividerBefore = idx === 2 && ownerFilterOptions.length > 2;
                  return (
                    <React.Fragment key={opt.value}>
                      {showDividerBefore && (
                        <div className="my-1 border-t border-[var(--macos-hairline-subtle)]" />
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={Boolean(isSelected)}
                        data-testid={`owner-filter-option-${opt.value}`}
                        onClick={() => handleOwnerFilterChange(opt.value)}
                        className={`w-full min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-sm sm:text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#007AFF]/12 dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#0A84FF] font-semibold'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Check
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                          <span
                            className={`truncate ${
                              opt.kind === 'unassigned' && !isSelected
                                ? 'text-[#FF9500] dark:text-[#FF9F0A] font-medium'
                                : ''
                            }`}
                          >
                            {getOwnerOptionLabel(opt)}
                          </span>
                          {opt.inactive && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-black/[0.08] dark:bg-white/[0.14] text-[var(--macos-text-secondary)]">
                              {t('ปิดใช้งาน', 'Disabled')}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums text-[11px] font-medium text-[var(--macos-text-secondary)]">
                          ({opt.count.toLocaleString('en-US')})
                        </span>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {canBulkAssign && selectedIds.length > 0 && (
        <div
          data-testid="bulk-assign-owner-bar"
          className="shrink-0 macos-panel px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-[#007AFF]/25 dark:border-[#0A84FF]/30 bg-[#007AFF]/[0.06] dark:bg-[#0A84FF]/[0.12]"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            <UserCheck className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
            <span>
              {t(
                `เลือกแล้ว ${selectedIds.length} ราย (ใบเสนอราคาและค้างส่งจะย้ายตาม)`,
                `${selectedIds.length} selected (quotations & backorders move together)`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkOwnerUsername}
              onChange={(e) => setBulkOwnerUsername(e.target.value)}
              aria-label={t('เลือกพนักงานขายผู้รับผิดชอบ', 'Select owner')}
              className="min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-none rounded-xl border border-[var(--macos-hairline)] bg-[var(--macos-surface)] px-3 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
            >
              <option value="">{t('-- เลือกผู้รับผิดชอบ --', '-- Select owner --')}</option>
              {activeAssignableUsers.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.name ? `${u.name} (${u.username})` : u.username} · {u.role}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!bulkOwnerUsername || bulkAssigning}
              onClick={handleBulkAssignSubmit}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold macos-nav-active disabled:opacity-50 text-white cursor-pointer"
            >
              {bulkAssigning
                ? t('กำลังย้าย...', 'Assigning...')
                : t('ย้ายผู้รับผิดชอบ', 'Assign Owner')}
            </button>
            <button
              type="button"
              disabled={bulkAssigning}
              onClick={() => setSelectedIds([])}
              className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-medium macos-btn-secondary cursor-pointer"
            >
              {t('ล้างที่เลือก', 'Clear')}
            </button>
          </div>
        </div>
      )}

      {/* List */}
      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center space-y-2.5">
            <Users className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p
              data-testid="customers-empty-message"
              className="text-sm font-medium text-[var(--macos-text-secondary)]"
            >
              {isOwnerFilterEmptyState(effectiveOwnerFilter)
                ? t('ไม่มีลูกค้าของผู้รับผิดชอบคนนี้', 'No customers assigned to this owner')
                : t('ไม่พบข้อมูลลูกค้า', 'No customers found')}
            </p>
            {canAssignOwner && isOwnerFilterActive(effectiveOwnerFilter) && (
              <button
                type="button"
                onClick={() => handleOwnerFilterChange(OWNER_FILTER_ALL)}
                className="min-h-[40px] sm:min-h-[34px] px-4 rounded-full text-xs font-semibold macos-btn-secondary cursor-pointer"
              >
                {t('แสดงทั้งหมด', 'Show all')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              ref={desktopScrollRef}
              className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto scroll-touch"
            >
              <table
                className={`w-full text-left border-collapse text-sm ${
                  canAssignOwner ? 'min-w-[1060px]' : 'min-w-[880px]'
                }`}
              >
                <thead className="macos-table-sticky-head">
                  <tr className="text-xs font-semibold text-center">
                    {canBulkAssign && (
                      <th className="w-10 px-2 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={toggleSelectPage}
                          aria-label={t('เลือกทั้งหมดในหน้านี้', 'Select all on this page')}
                          className="w-4 h-4 accent-[#007AFF] cursor-pointer align-middle"
                        />
                      </th>
                    )}
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('รหัสลูกค้า', 'Customer Code')}</th>
                    <th className="px-2.5 py-3 text-center min-w-[200px]">{t('ชื่อลูกค้า', 'Customer Name')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('สาขา', 'Branch')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('เลขผู้เสียภาษี', 'Tax ID')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('ชำระเงิน', 'Terms')}</th>
                    {canAssignOwner && (
                      <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('ผู้รับผิดชอบ', 'Owner')}</th>
                    )}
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
                      {canBulkAssign && (
                        <td
                          className="px-2 py-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedIdSet.has(c.id)}
                            onChange={() => toggleSelectId(c.id)}
                            aria-label={t(`เลือกลูกค้า ${c.name}`, `Select customer ${c.name}`)}
                            className="w-4 h-4 accent-[#007AFF] cursor-pointer align-middle"
                          />
                        </td>
                      )}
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
                      {canAssignOwner && (
                        <td className="px-2.5 py-3 text-center text-xs whitespace-nowrap max-w-[160px] truncate" title={resolveOwnerDisplay(c.ownerUsername) || t('ยังไม่ระบุผู้รับผิดชอบ', 'Unassigned')}>
                          {c.ownerUsername ? (
                            <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {resolveOwnerDisplay(c.ownerUsername)}
                            </span>
                          ) : (
                            <span className="text-[#FF9500] dark:text-[#FF9F0A] font-medium">
                              {t('ยังไม่ระบุ', 'Unassigned')}
                            </span>
                          )}
                        </td>
                      )}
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
                      <div className="flex items-center gap-2 min-w-0">
                        {canBulkAssign && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectId(c.id);
                            }}
                            aria-label={t(`เลือกลูกค้า ${c.name}`, `Select customer ${c.name}`)}
                            className="w-8 h-8 -ml-1.5 flex items-center justify-center shrink-0"
                          >
                            <input
                              type="checkbox"
                              checked={selectedIdSet.has(c.id)}
                              onChange={() => undefined}
                              tabIndex={-1}
                              className="w-4 h-4 accent-[#007AFF] pointer-events-none"
                            />
                          </button>
                        )}
                        <span className="font-mono-nums text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] truncate">
                          {c.code}
                        </span>
                      </div>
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
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--macos-text-secondary)] tabular-nums break-words">
                      <span>{t('โทร:', 'Tel:')} {c.phone || '-'}</span>
                      {canAssignOwner && (
                        <span className={c.ownerUsername ? 'font-medium text-[#1D1D1F] dark:text-[#F5F5F7]' : 'font-medium text-[#FF9500] dark:text-[#FF9F0A]'}>
                          {t('ผู้รับผิดชอบ:', 'Owner:')}{' '}
                          {c.ownerUsername
                            ? resolveOwnerDisplay(c.ownerUsername)
                            : t('ยังไม่ระบุ', 'Unassigned')}
                        </span>
                      )}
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
                  {canAssignOwner && (
                    <div className="px-3.5 py-2.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('พนักงานขายผู้รับผิดชอบ', 'Assigned Owner')}
                      </div>
                      <div className={`text-xs sm:text-sm font-medium break-words ${detailCustomer.ownerUsername ? 'text-[#1D1D1F] dark:text-[#F5F5F7]' : 'text-[#FF9500] dark:text-[#FF9F0A]'}`}>
                        {detailCustomer.ownerUsername
                          ? resolveOwnerDisplay(detailCustomer.ownerUsername)
                          : t('ยังไม่ระบุ', 'Unassigned')}
                      </div>
                    </div>
                  )}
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
                    {canAssignOwner && (
                      <div className="px-3.5 py-2.5 min-w-0">
                        <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                          {t('ผู้รับผิดชอบ', 'Assigned Owner')}
                        </label>
                        <select
                          value={ownerUsername}
                          onChange={(e) => setOwnerUsername(e.target.value)}
                          className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                        >
                          <option value="">{t('-- ยังไม่ระบุ --', '-- Unassigned --')}</option>
                          {editAssignableUsers.map((u) => (
                            <option key={u.username} value={u.username}>
                              {u.name ? `${u.name} (${u.username})` : u.username} · {u.role}
                              {u.status === 'Inactive' ? ` (${t('ปิดใช้งาน', 'Inactive')})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {editing && (
                      <div className="px-3.5 py-2.5 min-w-0 space-y-2 bg-black/[0.015] dark:bg-white/[0.02]">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={syncQuotationsEnabled}
                            onChange={(e) => setSyncQuotationsEnabled(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#007AFF] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {t('อัปเดตข้อมูลลูกค้าในใบเสนอราคาเดิมด้วย', 'Sync customer details to existing quotations')}
                            </div>
                            <div className="text-[11px] text-[var(--macos-text-secondary)]">
                              {t(
                                'ซิงค์ไปยังประวัติใบเสนอราคา หน้า A4 และ Google Sheets อัตโนมัติ',
                                'Updates quotation history, A4 view, and Google Sheets'
                              )}
                            </div>
                          </div>
                        </label>
                        {syncQuotationsEnabled && (
                          <div className="flex flex-wrap gap-2 pl-6">
                            <label className="inline-flex items-center gap-1.5 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer">
                              <input
                                type="radio"
                                name="syncQuotationsMode"
                                value="fill_and_changed"
                                checked={syncQuotationsMode === 'fill_and_changed'}
                                onChange={() => setSyncQuotationsMode('fill_and_changed')}
                                className="accent-[#007AFF]"
                              />
                              <span>{t('เติมช่องว่าง / ช่องที่แก้', 'Fill blanks & changes')}</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer">
                              <input
                                type="radio"
                                name="syncQuotationsMode"
                                value="overwrite"
                                checked={syncQuotationsMode === 'overwrite'}
                                onChange={() => setSyncQuotationsMode('overwrite')}
                                className="accent-[#007AFF]"
                              />
                              <span>{t('อัปเดตทับข้อมูลเดิมทั้งหมด', 'Overwrite all customer fields')}</span>
                            </label>
                          </div>
                        )}
                      </div>
                    )}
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
