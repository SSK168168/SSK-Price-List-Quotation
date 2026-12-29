import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Plus, Trash2, UserCog, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  isImeComposingEvent,
  isTopmostDialog,
  shouldHandleEscapeKey,
} from '../shared/keyboardNav';
import { DEFAULT_PAGE_SIZE, paginateItems } from '../shared/pagination';
import type { NotificationFocusTarget } from '../shared/notificationHelpers';
import type { UserAccount, UserRole, UserStatus } from '../shared/types';
import { PaginationBar } from './PaginationBar';
import { SwipeableRow } from './SwipeableRow';
import { useBackHandler } from '../hooks/useBackHandler';

interface UsersPageProps {
  users: UserAccount[];
  currentUsername: string;
  focusTarget?: NotificationFocusTarget | null;
  onSaveUser: (data: Partial<UserAccount>) => Promise<void>;
  onToggleUserStatus?: (user: UserAccount) => Promise<void>;
  onDeleteUser: (user: UserAccount) => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({
  users,
  currentUsername,
  focusTarget = null,
  onSaveUser,
  onToggleUserStatus,
  onDeleteUser,
}) => {
  const { t } = useLanguage();
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  useBackHandler(formOpen, () => setFormOpen(false));

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Sale');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<UserStatus>('Active');
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const formDialogRef = useRef<HTMLDivElement | null>(null);

  const { pageItems, safePage, totalPages, totalItems, startItem, endItem } = paginateItems(
    users,
    currentPage
  );

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  };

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
    setPassword('');
    setRole(u.role);
    setName(u.name);
    setPhone(u.phone || '');
    setStatus(u.status);
    setFormOpen(true);
  };

  const lastHandledFocusNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusTarget || focusTarget.page !== 'users') return;
    if (lastHandledFocusNonceRef.current === focusTarget.nonce) return;
    lastHandledFocusNonceRef.current = focusTarget.nonce;
    const key = (focusTarget.targetId || focusTarget.searchQuery || '').trim().toLowerCase();
    if (!key) return;
    const idx = users.findIndex(
      (u) =>
        (u.id || '').trim().toLowerCase() === key ||
        u.username.trim().toLowerCase() === key
    );
    if (idx >= 0) {
      setCurrentPage(Math.floor(idx / DEFAULT_PAGE_SIZE) + 1);
      if (focusTarget.openDetail !== false) {
        openEdit(users[idx]);
      }
    }
  }, [focusTarget, users]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !name.trim()) return;
    const trimmedPassword = password.trim();
    if ((!editingUser && trimmedPassword.length < 8) || (trimmedPassword.length > 0 && trimmedPassword.length < 8)) {
      return;
    }
    setSaving(true);
    try {
      await onSaveUser({
        id: editingUser?.id,
        username: username.trim(),
        ...(trimmedPassword ? { password: trimmedPassword } : {}),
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
          <h2 className="text-base sm:text-xl font-bold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
            {t('จัดการผู้ใช้งานระบบ', 'User Management')}
          </h2>
          <p className="text-[11px] sm:text-sm text-[var(--macos-text-secondary)] truncate tabular-nums">
            {t(
              `ทั้งหมด ${users.length} บัญชี · เฉพาะ Super Admin`,
              `${users.length} accounts · Super Admin only`
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="shrink-0 min-h-[38px] sm:min-h-[38px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold macos-nav-active hover:brightness-105 text-white transition-all whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t('เพิ่มผู้ใช้งาน', 'Add User')}</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col macos-panel overflow-hidden">
        {users.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <UserCog className="w-9 h-9 text-[#C7C7CC] dark:text-[#636366] mx-auto" />
            <p className="text-sm text-[var(--macos-text-secondary)]">
              {t('ไม่พบผู้ใช้งานในระบบ', 'No user accounts found')}
            </p>
          </div>
        ) : (
          <>
            <div
              ref={desktopScrollRef}
              className="hidden lg:block flex-1 min-h-0 overflow-x-auto overflow-y-auto scroll-touch"
            >
              <table className="w-full min-w-[760px] text-left border-collapse text-sm">
                <thead className="macos-table-sticky-head">
                  <tr className="text-xs font-semibold text-center">
                    <th className="p-3.5 text-center whitespace-nowrap">{t('ชื่อผู้ใช้', 'Username')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('สิทธิ์ (Role)', 'Role')}</th>
                    <th className="p-3.5 text-center min-w-[160px]">{t('ชื่อ-นามสกุล', 'Full Name')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('เบอร์โทร', 'Phone')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('สถานะ', 'Status')}</th>
                    <th className="p-3.5 text-center whitespace-nowrap">{t('จัดการ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--macos-hairline-subtle)]">
                  {pageItems.map((u, rowIdx) => {
                    const isSelf =
                      u.username.toLowerCase() === currentUsername.toLowerCase();
                    const isRowSelected = formOpen && editingUser?.id === u.id;
                    return (
                      <tr
                        key={u.id}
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
                            if (rowIdx > 0) focusRow(rowIdx - 1);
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
                            openEdit(u);
                          }
                        }}
                        onClick={() => openEdit(u)}
                        className={`cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:bg-[var(--macos-row-selected-bg)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--macos-accent)] ${
                          isRowSelected ? 'macos-row-selected' : ''
                        }`}
                      >
                        <td className="p-3.5 font-mono-nums font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {u.username}
                        </td>
                        <td className="p-3.5 font-medium text-[#007AFF] dark:text-[#0A84FF]">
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
                                className="p-2 rounded-full text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 dark:hover:bg-[#0A84FF]/18 transition-colors"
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
                                  className="p-2 rounded-full text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.10] dark:hover:bg-[#FF453A]/20 transition-colors"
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

            <div
              ref={mobileScrollRef}
              className="lg:hidden flex-1 min-h-0 overflow-y-auto scroll-touch divide-y divide-[var(--macos-hairline-subtle)]"
            >
              {pageItems.map((u) => {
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
                      className="cursor-pointer p-3.5 space-y-2 bg-[var(--macos-surface)] hover:bg-[#F2F2F7]/75 dark:hover:bg-[#323236]/75 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-nums font-bold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {u.username}
                        </span>
                        {renderStatusSwitch(u, isSelf)}
                      </div>
                      <div className="text-sm text-[#1D1D1F]/85 dark:text-[#D1D1D6]">
                        {u.name} ·{' '}
                        <span className="font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                          {u.role}
                        </span>
                      </div>
                      {u.phone?.trim() && (
                        <div className="text-xs text-[var(--macos-text-secondary)] tabular-nums">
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

        <PaginationBar
          safePage={safePage}
          totalPages={totalPages}
          totalItems={totalItems}
          startItem={startItem}
          endItem={endItem}
          onPageChange={handlePageChange}
        />
      </div>

      {formOpen &&
        createPortal(
          <div
            ref={formDialogRef}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editingUser ? t('แก้ไขผู้ใช้งาน', 'Edit User') : t('เพิ่มผู้ใช้งาน', 'Add User')}
          >
            <div className="macos-sheet w-full max-w-md overflow-hidden flex flex-col max-h-full animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 py-3 macos-toolbar border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate min-w-0">
                  {editingUser ? t('แก้ไขผู้ใช้งาน', 'Edit User') : t('เพิ่มผู้ใช้งาน', 'Add User')}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label={t('ปิด', 'Close')}
                  className="macos-modal-close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="flex-1 min-h-0 p-4 sm:p-5 bg-[#F5F5F7]/55 dark:bg-[#161618]/45 overflow-y-auto overflow-x-hidden scroll-touch">
                  <div className="macos-inset-group divide-y divide-[var(--macos-hairline)]">
                    <div className="min-w-0 px-3.5 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('ชื่อผู้ใช้ *', 'Username *')}
                      </label>
                      <input
                        type="text"
                        required
                        autoFocus
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 px-3.5 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('รหัสผ่าน', 'Password')}{' '}
                        {editingUser ? t('(เว้นว่างหากไม่เปลี่ยน)', '(Leave blank to keep current)') : '*'}
                      </label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        required={!editingUser}
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                      <p className="mt-0.5 text-[11px] text-[var(--macos-text-secondary)]">
                        {password.trim().length > 0 && password.trim().length < 8
                          ? t('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร', 'Password must be at least 8 characters')
                          : t('อย่างน้อย 8 ตัวอักษรสำหรับรหัสผ่านใหม่', 'At least 8 characters for new passwords')}
                      </p>
                    </div>
                    <div className="min-w-0 px-3.5 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('สิทธิ์ (Role)', 'Role')}
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      >
                        <option value="Super Admin">Super Admin</option>
                        <option value="Admin">Admin</option>
                        <option value="Sale">Sale</option>
                      </select>
                    </div>
                    <div className="min-w-0 px-3.5 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('ชื่อ-นามสกุล *', 'Full Name *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 px-3.5 py-2.5 focus-within:bg-[#007AFF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.05] transition-colors">
                      <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-0.5">
                        {t('เบอร์โทร', 'Phone Number')}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t('เช่น 081-234-5678', 'e.g. 081-234-5678')}
                        className="w-full min-h-[28px] bg-transparent px-1 -mx-1 rounded-md text-base sm:text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0 px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-[11px] font-semibold text-[var(--macos-text-secondary)]">
                          {t('สถานะการใช้งาน', 'Account Status')}
                        </span>
                        <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {status === 'Active'
                            ? t('เปิดใช้งาน (Active)', 'Active')
                            : t('ระงับการใช้งาน (Inactive)', 'Inactive')}
                        </span>
                      </div>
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
