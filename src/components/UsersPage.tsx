import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Plus, Trash2, UserCog, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import type { UserAccount, UserRole, UserStatus } from '../shared/types';
import { SwipeableRow } from './SwipeableRow';
import { useBackHandler } from '../hooks/useBackHandler';

interface UsersPageProps {
  users: UserAccount[];
  currentUsername: string;
  onSaveUser: (data: Partial<UserAccount>) => Promise<void>;
  onToggleUserStatus?: (user: UserAccount) => Promise<void>;
  onDeleteUser: (user: UserAccount) => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({
  users,
  currentUsername,
  onSaveUser,
  onToggleUserStatus,
  onDeleteUser,
}) => {
  const { t } = useLanguage();
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useBackHandler(formOpen, () => setFormOpen(false));

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Sale');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<UserStatus>('Active');
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const formDialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!formOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shouldHandleEscapeKey(e)) return;
      if (!isTopmostDialog(formDialogRef.current)) return;
      e.preventDefault();
      e.stopPropagation();
      setFormOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [formOpen]);

  const focusRow = (index: number) => {
    const target = rowRefs.current[index];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  };

  const openAdd = () => {
    setEditingUser(null);
    setUsername('');
    setPassword('');
    setRole('Sale');
    setName('');
    setPhone('');
    setStatus('Active');
    setFormOpen(true);
  };

  const openEdit = (u: UserAccount) => {
    setEditingUser(u);
    setUsername(u.username);
    setPassword(u.password || '');
    setRole(u.role);
    setName(u.name);
    setPhone(u.phone || '');
    setStatus(u.status);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !name.trim()) return;
    setSaving(true);
    try {
      await onSaveUser({
        id: editingUser?.id,
        username: username.trim(),
        password: password.trim(),
        role,
        name: name.trim(),
        phone: phone.trim(),
        status,
      });
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (u: UserAccount) => {
    const isSelf = u.username.toLowerCase() === currentUsername.toLowerCase();
    if (isSelf || togglingId === u.id) return;
    setTogglingId(u.id);
    try {
      if (onToggleUserStatus) {
        await onToggleUserStatus(u);
      } else {
        const nextStatus: UserStatus = u.status === 'Active' ? 'Inactive' : 'Active';
        await onSaveUser({
          id: u.id,
          username: u.username,
          password: u.password,
          role: u.role,
          name: u.name,
          phone: u.phone || '',
          status: nextStatus,
        });
      }
    } finally {
      setTogglingId(null);
    }
  };

  const renderStatusSwitch = (u: UserAccount, isSelf: boolean) => {
    const isActive = u.status === 'Active';
    const isBusy = togglingId === u.id;
    return (
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={isActive}
          disabled={isSelf || isBusy}
          onClick={(e) => {
            e.stopPropagation();
            toggleStatus(u);
          }}
          aria-label={t(
            `สลับสถานะผู้ใช้ ${u.username} (ปัจจุบัน ${u.status})`,
            `Toggle ${u.username} status (currently ${u.status})`
          )}
          title={
            isSelf
              ? t('ไม่สามารถปิดใช้งานบัญชีที่กำลังล็อกอินอยู่ได้', 'Cannot deactivate your own signed-in account')
              : isActive
                ? t('คลิกเพื่อปิดการใช้งาน (Inactive)', 'Click to set Inactive')
                : t('คลิกเพื่อเปิดการใช้งาน (Active)', 'Click to set Active')
          }
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] dark:focus-visible:ring-[#0A84FF] ${
            isSelf || isBusy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
          } ${
            isActive
              ? 'bg-[#34C759] border-[#34C759] dark:bg-[#30D158] dark:border-[#30D158]'
              : 'bg-[#D1D1D6] dark:bg-[#48484A] border-black/[0.10] dark:border-white/[0.14]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
              isActive ? 'translate-x-[22px]' : 'translate-x-[3px]'
            }`}
          />
        </button>
        <span
          className={`text-xs font-semibold min-w-[54px] text-left tabular-nums ${
            isActive
              ? 'text-[#248A3D] dark:text-[#30D158]'
              : 'text-[#86868B] dark:text-[#98989D]'
          }`}
        >
          {u.status}
        </span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-4 flex-1 min-w-0 min-h-0 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-xl font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
            {t('จัดการผู้ใช้งานระบบ', 'User Management')}
          </h2>
          <p className="text-[11px] sm:text-sm text-[#6E6E73] dark:text-[#98989D] truncate">
            {t(
              `ทั้งหมด ${users.length} บัญชี · เฉพาะ Super Admin`,
              `${users.length} accounts · Super Admin only`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="shrink-0 min-h-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white transition-colors whitespace-nowrap shadow-xs"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t('เพิ่มผู้ใช้งาน', 'Add User')}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#2C2C2E] border border-black/[0.13] dark:border-white/[0.08] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05)] overflow-hidden">
        {users.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <UserCog className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm text-[#6E6E73]">
              {t('ไม่พบผู้ใช้งานในระบบ', 'No user accounts found')}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden lg:block flex-1 min-h-0 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F2F2F7] dark:bg-[#2C2C2E] border-b border-black/[0.12] dark:border-white/[0.08] text-xs font-bold text-[#1D1D1F] dark:text-[#D1D1D6]">
                    <th className="p-3.5">{t('ชื่อผู้ใช้', 'Username')}</th>
                    <th className="p-3.5">{t('สิทธิ์ (Role)', 'Role')}</th>
                    <th className="p-3.5">{t('ชื่อ-นามสกุล', 'Full Name')}</th>
                    <th className="p-3.5">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="p-3.5 text-center">{t('สถานะ', 'Status')}</th>
                    <th className="p-3.5 text-center">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.08] dark:divide-white/[0.08]">
                  {users.map((u, rowIdx) => {
                    const isSelf =
                      u.username.toLowerCase() === currentUsername.toLowerCase();
                    return (
                      <tr
                        key={u.id}
                        ref={(el) => {
                          rowRefs.current[rowIdx] = el;
                        }}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (isImeComposingEvent(e)) return;
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (rowIdx < users.length - 1) focusRow(rowIdx + 1);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            if (rowIdx > 0) focusRow(rowIdx - 1);
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            openEdit(u);
                          }
                        }}
                        onClick={() => openEdit(u)}
                        className="cursor-pointer hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:bg-sky-50/70 dark:focus-visible:bg-sky-950/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0071E3] dark:focus-visible:ring-[#0A84FF]"
                      >
                        <td className="p-3.5 font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {u.username}
                        </td>
                        <td className="p-3.5 font-medium text-[#0071E3] dark:text-[#0A84FF]">
                          {u.role}
                        </td>
                        <td className="p-3.5 text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                          {u.name}
                        </td>
                        <td className="p-3.5 text-[#6E6E73] dark:text-[#D1D1D6] tabular-nums whitespace-nowrap">
                          {u.phone?.trim() || '-'}
                        </td>
                        <td className="p-3.5 text-center">
                          {renderStatusSwitch(u, isSelf)}
                        </td>
                        <td className="p-3.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(u);
                              }}
                              aria-label={t(`แก้ไขผู้ใช้ ${u.username}`, `Edit user ${u.username}`)}
                              className="p-2 rounded-lg text-[#0071E3] dark:text-[#0A84FF] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteUser(u);
                                }}
                                aria-label={t(`ลบผู้ใช้ ${u.username}`, `Delete user ${u.username}`)}
                                className="p-2 rounded-lg text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.08] dark:hover:bg-[#FF453A]/20"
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

            <div className="lg:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-black/[0.08] dark:divide-white/[0.08]">
              {users.map((u) => {
                const isSelf =
                  u.username.toLowerCase() === currentUsername.toLowerCase();
                return (
                  <SwipeableRow
                    key={u.id}
                    actions={[
                      {
                        label: t('แก้ไข', 'Edit'),
                        icon: <Pencil className="w-4 h-4" />,
                        tone: 'primary',
                        onClick: () => openEdit(u),
                      },
                      ...(!isSelf
                        ? [
                            {
                              label: t('ลบ', 'Delete'),
                              icon: <Trash2 className="w-4 h-4" />,
                              tone: 'danger' as const,
                              onClick: () => onDeleteUser(u),
                            },
                          ]
                        : []),
                    ]}
                  >
                    <div
                      onClick={() => openEdit(u)}
                      className="cursor-pointer p-3.5 space-y-2 bg-white dark:bg-[#2C2C2E] hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-nums font-bold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {u.username}
                        </span>
                        {renderStatusSwitch(u, isSelf)}
                      </div>
                      <div className="text-sm text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                        {u.name} ·{' '}
                        <span className="font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                          {u.role}
                        </span>
                      </div>
                      {u.phone?.trim() && (
                        <div className="text-xs text-[#86868B] dark:text-[#98989D] tabular-nums">
                          {t('เบอร์โทร :', 'Phone :')} {u.phone.trim()}
                        </div>
                      )}
                    </div>
                  </SwipeableRow>
                );
              })}
            </div>
          </>
        )}
      </div>

      {formOpen &&
        createPortal(
          <div
            ref={formDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editingUser ? t('แก้ไขผู้ใช้งาน', 'Edit User') : t('เพิ่มผู้ใช้งาน', 'Add User')}
          >
            <div className="bg-white dark:bg-[#2C2C2E] border border-black/[0.13] dark:border-white/[0.08] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-black/[0.10] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
                  {editingUser ? t('แก้ไขผู้ใช้งาน', 'Edit User') : t('เพิ่มผู้ใช้งาน', 'Add User')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-3.5 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1">
                      {t('ชื่อผู้ใช้ *', 'Username *')}
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1">
                      {t('รหัสผ่าน', 'Password')}{' '}
                      {editingUser ? t('(เว้นว่างหากไม่เปลี่ยน)', '(Leave blank to keep current)') : '*'}
                    </label>
                    <input
                      type="text"
                      required={!editingUser}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1">
                      {t('สิทธิ์ (Role)', 'Role')}
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl pl-3 pr-8 py-1.5 text-base sm:text-sm"
                    >
                      <option value="Super Admin">Super Admin</option>
                      <option value="Admin">Admin</option>
                      <option value="Sale">Sale</option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1">
                      {t('ชื่อ-นามสกุล *', 'Full Name *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1">
                      {t('เบอร์โทร', 'Phone Number')}
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={t('เช่น 081-234-5678', 'e.g. 081-234-5678')}
                      className="w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl px-3 py-1.5 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#98989D] mb-1.5">
                      {t('สถานะการใช้งาน', 'Account Status')}
                    </span>
                    <div className="min-h-[44px] flex items-center justify-between px-3.5 py-2 bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.15] dark:border-white/[0.12] rounded-xl">
                      <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {status === 'Active'
                          ? t('เปิดใช้งาน (Active)', 'Active')
                          : t('ระงับการใช้งาน (Inactive)', 'Inactive')}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={status === 'Active'}
                        onClick={() => setStatus((prev) => (prev === 'Active' ? 'Inactive' : 'Active'))}
                        aria-label={t('สลับสถานะ Active หรือ Inactive', 'Toggle Active or Inactive status')}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer ${
                          status === 'Active'
                            ? 'bg-[#34C759] border-[#34C759] dark:bg-[#30D158] dark:border-[#30D158]'
                            : 'bg-[#D1D1D6] dark:bg-[#48484A] border-black/[0.10] dark:border-white/[0.14]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                            status === 'Active' ? 'translate-x-[22px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="shrink-0 grid grid-cols-2 sm:flex sm:justify-end gap-2 px-4 sm:px-5 py-3 bg-[#F5F5F7] dark:bg-[#1C1C1E]/65 border-t border-black/[0.10] dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold bg-[#E5E5EA] dark:bg-[#3A3A3C] text-[#1D1D1F] dark:text-[#F5F5F7]"
                  >
                    {t('ยกเลิก', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 rounded-full text-xs font-semibold bg-[#0071E3] hover:bg-[#0077ED] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white disabled:opacity-50"
                  >
                    {saving ? t('กำลังบันทึก...', 'Saving...') : t('บันทึกผู้ใช้', 'Save User')}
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
