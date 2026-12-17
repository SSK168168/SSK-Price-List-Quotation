import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
import { isImeComposingEvent } from '../shared/keyboardNav';
import { normalizePaymentTermValue } from '../shared/quotationMath';
import { sortCustomers, type CustomerSortMode } from '../shared/customerUtils';
import type { Customer, UserRole } from '../shared/types';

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
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [phone, setPhone] = useState('');
  const [shipping, setShipping] = useState('');
  const [paymentTerm, setPaymentTerm] = useState('30');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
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
        c.phone.toLowerCase().includes(kw) ||
        c.taxId.toLowerCase().includes(kw)
    );
  }, [sortedCustomers, deferredSearchQuery]);

  useEffect(() => {
    if (!formOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (document.querySelector('[aria-labelledby="dialog-title"]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formOpen]);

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
    <div className="space-y-4 md:space-y-0 md:flex md:flex-col md:gap-4 md:flex-1 md:min-h-0">
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('ฐานข้อมูลลูกค้า', 'Customer Directory')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t(
              `ทั้งหมด ${customers.length} รายชื่อ`,
              `${customers.length} customers`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>{t('เพิ่มลูกค้า', 'Add Customer')}</span>
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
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
              'ค้นหารหัสลูกค้า, ชื่อร้าน, เบอร์โทร หรือเลขผู้เสียภาษี...',
              'Search by customer code, company name, phone, or tax ID...'
            )}
            className="w-full min-h-[44px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-10 pr-4 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400"
          />
        </div>
      </div>

      {/* List */}
      <div className="md:flex-1 md:min-h-[260px] md:flex md:flex-col bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Users className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {t('ไม่พบข้อมูลลูกค้า', 'No customers found')}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <th className="p-3.5 whitespace-nowrap">{t('รหัสลูกค้า', 'Customer Code')}</th>
                    <th className="p-3.5">{t('ชื่อลูกค้า', 'Customer Name')}</th>
                    <th className="p-3.5">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="p-3.5">{t('เลขผู้เสียภาษี', 'Tax ID')}</th>
                    <th className="p-3.5">{t('การขนส่ง', 'Shipping')}</th>
                    <th className="p-3.5 text-center">{t('ชำระเงิน', 'Terms')}</th>
                    <th className="p-3.5 text-center">{t('จัดการ', 'Actions')}</th>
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
                          openEdit(c);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          searchInputRef.current?.focus();
                        }
                      }}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors focus:outline-none focus-visible:bg-sky-50/70 dark:focus-visible:bg-sky-950/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#16325C] dark:focus-visible:ring-sky-400"
                    >
                      <td className="p-3.5 font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400 whitespace-nowrap">
                        {c.code}
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                          {c.address || '-'}
                        </div>
                      </td>
                      <td className="p-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {c.phone || '-'}
                      </td>
                      <td className="p-3.5 text-xs font-mono-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {c.taxId || '-'}
                      </td>
                      <td className="p-3.5 text-xs text-slate-600 dark:text-slate-400">
                        {c.shipping || '-'}
                      </td>
                      <td className="p-3.5 text-center text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {getPaymentTermLabel(c.paymentTerm, lang)}
                      </td>
                      <td className="p-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onStartQuoteForCustomer(c)}
                            aria-label={t(`สร้างใบเสนอราคาให้ ${c.name}`, `Create quotation for ${c.name}`)}
                            className="p-2 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
                          >
                            <FilePlus2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={t(`แก้ไขลูกค้า ${c.name}`, `Edit customer ${c.name}`)}
                            className="p-2 rounded-lg text-[#16325C] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteCustomer(c)}
                              aria-label={t(`ลบลูกค้า ${c.name}`, `Delete customer ${c.name}`)}
                              className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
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

            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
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
                  <div className="p-4 space-y-2 bg-white dark:bg-[#111A29]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-bold text-[#16325C] dark:text-sky-400">
                        {c.code}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {getPaymentTermLabel(c.paymentTerm, lang)}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                      {c.address || '-'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums break-words">
                      {t('โทร:', 'Tel:')} {c.phone || '-'} · {t('ขนส่ง:', 'Ship:')} {c.shipping || '-'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => onStartQuoteForCustomer(c)}
                        className="flex-1 min-w-[130px] min-h-[42px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      >
                        {t('สร้างใบเสนอราคา', 'Create Quotation')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="min-h-[42px] min-w-[68px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-300"
                      >
                        {t('แก้ไข', 'Edit')}
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomer(c)}
                          className="min-h-[42px] min-w-[56px] inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                        >
                          {t('ลบ', 'Delete')}
                        </button>
                      )}
                    </div>
                  </div>
                </SwipeableRow>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Form Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-3"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
        >
          <div className="bg-white dark:bg-[#111A29] border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editing ? t('แก้ไขข้อมูลลูกค้า', 'Edit Customer') : t('เพิ่มลูกค้าใหม่', 'Add New Customer')}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label={t('ปิดฟอร์มลูกค้า', 'Close customer form')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3 overflow-y-auto scroll-touch">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {t('รหัสลูกค้า', 'Customer Code')}
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={t('เว้นว่างเพื่อสร้างอัตโนมัติ', 'Leave blank to auto-generate')}
                    className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-base sm:text-sm"
                  />
                </div>
                <div>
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
              <div>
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
                <div>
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
                <div>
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
                <div>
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
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {t('เงื่อนไขชำระ', 'Payment Terms')}
                  </label>
                  <select
                    value={paymentTerm}
                    onChange={(e) => setPaymentTerm(e.target.value)}
                    className="w-full min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl pl-3 pr-8 py-1.5 text-base sm:text-sm"
                  >
                    {paymentTerm && !['7', '15', '30', '45', '60', '90', 'เงินสด'].includes(paymentTerm) && (
                      <option value={paymentTerm}>
                        {/^\d+$/.test(paymentTerm)
                          ? t(`${paymentTerm} วัน`, `${paymentTerm} Days`)
                          : paymentTerm}
                      </option>
                    )}
                    <option value="7">{t('7 วัน', '7 Days')}</option>
                    <option value="15">{t('15 วัน', '15 Days')}</option>
                    <option value="30">{t('30 วัน', '30 Days')}</option>
                    <option value="45">{t('45 วัน', '45 Days')}</option>
                    <option value="60">{t('60 วัน', '60 Days')}</option>
                    <option value="90">{t('90 วัน', '90 Days')}</option>
                    <option value="เงินสด">{t('เงินสด', 'Cash')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 safe-bottom">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800"
                >
                  {t('ยกเลิก', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 text-white disabled:opacity-50"
                >
                  {saving ? t('กำลังบันทึก...', 'Saving...') : t('บันทึก', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
