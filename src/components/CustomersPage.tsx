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
import { SwipeableRow } from './SwipeableRow';
import { getPaymentTermLabel } from '../shared/i18n';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { normalizePaymentTermValue } from '../shared/quotationMath';
import { sortCustomers, type CustomerSortMode } from '../shared/customerUtils';
import type { Customer, UserRole } from '../shared/types';
import { useBackHandler } from '../hooks/useBackHandler';

interface CustomersPageProps {
  customers: Customer[];
  userRole: UserRole;
  onSaveCustomer: (customer: Partial<Customer>) => Promise<void>;
  onDeleteCustomer: (customer: Customer) => void;
  onStartQuoteForCustomer: (customer: Customer) => void;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  userRole,
  onSaveCustomer,
  onDeleteCustomer,
  onStartQuoteForCustomer,
}) => {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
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
          <h2 className="text-base sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
            {t('ฐานข้อมูลลูกค้า', 'Customer Directory')}
          </h2>
          <p className="text-[11px] sm:text-sm text-slate-500 dark:text-slate-400">
            {t(
              `ทั้งหมด ${customers.length} รายชื่อ`,
              `${customers.length} customers`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="shrink-0 min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t('เพิ่มลูกค้า', 'Add Customer')}</span>
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 sm:p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            data-search-input="true"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (isImeComposingEvent(e)) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                if (searchQuery) setSearchQuery('');
                else e.currentTarget.blur();
              } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
                if (filtered.length > 0) {
                  e.preventDefault();
                  focusRow(0);
                }
              }
            }}
            placeholder={t(
              'ค้นหารหัสลูกค้า, ชื่อร้าน, สาขา, เบอร์โทร หรือเลขผู้เสียภาษี...',
              'Search by customer code, company name, branch, phone, or tax ID...'
            )}
            className="w-full min-h-[40px] sm:min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400"
          />
        </div>
      </div>

      {/* List */}
      <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2">
            <Users className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {t('ไม่พบข้อมูลลูกค้า', 'No customers found')}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <th className="px-2.5 py-3 whitespace-nowrap">{t('รหัสลูกค้า', 'Customer Code')}</th>
                    <th className="px-2.5 py-3">{t('ชื่อลูกค้า', 'Customer Name')}</th>
                    <th className="px-2.5 py-3 whitespace-nowrap">{t('สาขา', 'Branch')}</th>
                    <th className="px-2.5 py-3 whitespace-nowrap">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="px-2.5 py-3 whitespace-nowrap">{t('เลขผู้เสียภาษี', 'Tax ID')}</th>
                    <th className="px-2.5 py-3 whitespace-nowrap">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('ชำระเงิน', 'Terms')}</th>
                    <th className="px-2.5 py-3 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((c, rowIdx) => (
                    <tr
                      key={c.id}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (isImeComposingEvent(e)) return;
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (rowIdx < filtered.length - 1) focusRow(rowIdx + 1);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (rowIdx === 0) searchInputRef.current?.focus();
                          else focusRow(rowIdx - 1);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          setDetailCustomer(c);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          searchInputRef.current?.focus();
                        }
                      }}
                      onClick={() => setDetailCustomer(c)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors focus:outline-none focus-visible:bg-sky-50/70 dark:focus-visible:bg-sky-950/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400"
                    >
                      <td className="px-2.5 py-3 font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400 whitespace-nowrap">
                        {c.code}
                      </td>
                      <td className="px-2.5 py-3 min-w-[180px] max-w-[260px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={c.name}>
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate" title={c.address || ''}>
                          {c.address || '-'}
                        </div>
                      </td>
                      <td className="px-2.5 py-3 text-xs text-slate-700 dark:text-slate-300 max-w-[140px] truncate" title={c.branch || ''}>
                        {c.branch || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs text-slate-700 dark:text-slate-300 max-w-[155px] truncate tabular-nums" title={c.phone || ''}>
                        {c.phone || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs font-mono-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {c.taxId || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-[115px] truncate" title={c.shipping || ''}>
                        {c.shipping || '-'}
                      </td>
                      <td className="px-2.5 py-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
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
                            className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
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
                            className="p-1.5 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800"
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
                              className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (swipe-to-reveal actions only; tap card to open details) */}
            <div className="md:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((c) => (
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
                    className="cursor-pointer p-3.5 space-y-1.5 bg-white dark:bg-[#111A29] hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400">
                        {c.code}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 shrink-0">
                        {getPaymentTermLabel(c.paymentTerm, lang)}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                      {c.name}
                    </div>
                    {c.branch && (
                      <div className="text-xs font-medium text-[#16325C] dark:text-sky-400 break-words">
                        {t('สาขา:', 'Branch:')} {c.branch}
                      </div>
                    )}
                    <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
                      {c.address || '-'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums break-words">
                      {t('โทร:', 'Tel:')} {c.phone || '-'}
                    </div>
                  </div>
                </SwipeableRow>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Customer Detail Modal */}
      {detailCustomer &&
        createPortal(
          <div
            ref={detailDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('รายละเอียดลูกค้า', 'Customer Details')}
            onClick={() => setDetailCustomer(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter"
            >
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400">
                    {detailCustomer.code || '-'}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {detailCustomer.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailCustomer(null)}
                  aria-label={t('ปิดรายละเอียดลูกค้า', 'Close customer details')}
                  className="min-h-[38px] min-w-[38px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-3 overflow-y-auto overflow-x-hidden scroll-touch text-sm">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    {t('สาขา', 'Branch')}
                  </div>
                  <div className="text-slate-900 dark:text-slate-100 break-words font-medium leading-snug">
                    {detailCustomer.branch || '-'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    {t('ที่อยู่', 'Address')}
                  </div>
                  <div className="text-slate-900 dark:text-slate-100 break-words leading-snug">
                    {detailCustomer.address || '-'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
                  <div className="min-w-0 bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      {t('เบอร์โทรศัพท์', 'Phone')}
                    </div>
                    <div className="text-xs sm:text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100 break-words">
                      {detailCustomer.phone || '-'}
                    </div>
                  </div>
                  <div className="min-w-0 bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      {t('เลขประจำตัวผู้เสียภาษี', 'Tax ID')}
                    </div>
                    <div className="text-xs sm:text-sm font-mono-nums font-medium text-slate-900 dark:text-slate-100 break-all">
                      {detailCustomer.taxId || '-'}
                    </div>
                  </div>
                  <div className="min-w-0 bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      {t('การขนส่ง', 'Shipping Method')}
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                      {detailCustomer.shipping || '-'}
                    </div>
                  </div>
                  <div className="min-w-0 bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                      {t('เงื่อนไขชำระ', 'Payment Terms')}
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                      {getPaymentTermLabel(detailCustomer.paymentTerm, lang)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="shrink-0 px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailCustomer;
                    setDetailCustomer(null);
                    onStartQuoteForCustomer(target);
                  }}
                  className="flex-1 min-w-[140px] min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                >
                  <FilePlus2 className="w-4 h-4 shrink-0" />
                  <span>{t('สร้างใบเสนอราคา', 'Create Quotation')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailCustomer;
                    setDetailCustomer(null);
                    openEdit(target);
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('แก้ไข', 'Edit')}</span>
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailCustomer;
                      setDetailCustomer(null);
                      onDeleteCustomer(target);
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('ลบ', 'Delete')}</span>
                  </button>
                )}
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
          >
            <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate min-w-0">
                  {editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิดฟอร์มลูกค้า', 'Close customer form')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-3 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('รหัสลูกค้า', 'Customer Code')}
                      </label>
                      <input
                        type="text"
                        autoFocus
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder={t('เว้นว่างเพื่อสร้างอัตโนมัติ', 'Leave blank to auto-generate')}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('ชื่อลูกค้า / ร้านค้า *', 'Customer / Company Name *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('สาขา', 'Branch')}
                    </label>
                    <input
                      type="text"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      placeholder={t('สำนักงานใหญ่ / ชื่อสาขา', 'Head Office / Branch Name')}
                      className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('ที่อยู่', 'Address')}
                    </label>
                    <textarea
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-base sm:text-sm resize-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('เลขประจำตัวผู้เสียภาษี', 'Tax ID')}
                      </label>
                      <input
                        type="text"
                        value={taxId}
                        onChange={(e) => setTaxId(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('เบอร์โทรศัพท์', 'Phone')}
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('การขนส่ง', 'Shipping Method')}
                      </label>
                      <input
                        type="text"
                        value={shipping}
                        onChange={(e) => setShipping(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {t('เงื่อนไขชำระ', 'Payment Terms')}
                      </label>
                      <select
                        value={
                          ['เงินสด', '30', '60', '90'].includes(paymentTerm)
                            ? paymentTerm
                            : '30'
                        }
                        onChange={(e) => setPaymentTerm(e.target.value)}
                        className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl pl-3 pr-8 py-1.5 text-base sm:text-sm"
                      >
                        <option value="เงินสด">{t('เงินสด', 'Cash')}</option>
                        <option value="30">{t('30 วัน', '30 Days')}</option>
                        <option value="60">{t('60 วัน', '60 Days')}</option>
                        <option value="90">{t('90 วัน', '90 Days')}</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="shrink-0 grid grid-cols-2 sm:flex sm:justify-end gap-2 px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white disabled:opacity-50"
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
