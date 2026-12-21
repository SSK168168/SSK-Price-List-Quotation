import React, { useRef, useState } from 'react';
import { Loader2, Moon, Sun } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { loginRequest } from '../services/api';
import { resolvePublicAssetUrl } from '../shared/gasRemoteHelpers';
import { isImeComposingEvent } from '../shared/keyboardNav';
import type { UserAccount } from '../shared/types';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onLoginSuccess: (user: UserAccount) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  isDark,
  onToggleTheme,
  onLoginSuccess,
}) => {
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const usernameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const logoSrc = resolvePublicAssetUrl(
    '/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg',
    import.meta.env.BASE_URL
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginRequest(username.trim(), password.trim());
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setError(res.message || t('ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง', 'Invalid username or password'));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('เกิดข้อผิดพลาดในการเข้าสู่ระบบ', 'An error occurred during sign-in')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if (isImeComposingEvent(e)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (error) setError('');
      if (password) {
        setPassword('');
      } else {
        setUsername('');
        usernameRef.current?.focus();
      }
    }
  };

  return (
    <div className="h-dvh overflow-y-auto scroll-touch flex flex-col justify-between bg-[#F5F5F7] dark:bg-[#161618] text-[#1D1D1F] dark:text-[#F5F5F7] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-4 sm:p-6 transition-colors">
      <div className="flex items-center justify-end gap-2">
        <PWAInstallButton variant="compact" />
        <LanguageToggle />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            isDark
              ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
              : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode')
          }
          className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-[var(--macos-hairline)] macos-toolbar text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:bg-white dark:hover:bg-[#323236] transition-colors shadow-[var(--macos-inner-highlight),0_1px_2px_rgba(0,0,0,0.05)]"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#FFD60A]" /> : <Moon className="w-4 h-4 text-[#007AFF]" />}
          <span>{isDark ? t('โหมดสว่าง', 'Light Mode') : t('โหมดมืด', 'Dark Mode')}</span>
        </button>
      </div>

      <div className="w-full max-w-[400px] mx-auto my-auto">
        <div className="macos-sheet p-7 sm:p-9">
          <div className="text-center mb-7">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-[#18191B] ring-1 ring-black/15 dark:ring-white/15 shadow-md overflow-hidden mb-4">
              <img
                src={logoSrc}
                alt={t('SSK โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'SSK Logo - Srisongsakul Lohakit')}
                className="w-full h-full object-cover scale-[1.14]"
              />
            </div>
            <h1 className="text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-[-0.025em]">
              {t('เข้าสู่ระบบ', 'Sign In')}
            </h1>
            <p className="text-[var(--macos-text-secondary)] text-xs sm:text-[13px] mt-1">
              {t(
                'ห.จ.ก.ศรีสองสกุลโลหะกิจ',
                'Srisongsakul Lohakit Ltd., Part.'
              )}
            </p>
          </div>

          <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5"
              >
                {t('ชื่อผู้ใช้งาน (Username)', 'Username')}
              </label>
              <input
                ref={usernameRef}
                id="login-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (isImeComposingEvent(e)) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    passwordRef.current?.focus();
                  }
                }}
                placeholder={t('กรอกชื่อผู้ใช้งาน', 'Enter username')}
                autoComplete="username"
                className="w-full min-h-[44px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:bg-white dark:focus:bg-[#3A3A40] focus:border-[#007AFF] dark:focus:border-[#0A84FF] focus:ring-[3px] focus:ring-[#007AFF]/20 dark:focus:ring-[#0A84FF]/25 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5"
              >
                {t('รหัสผ่าน (Password)', 'Password')}
              </label>
              <input
                ref={passwordRef}
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (isImeComposingEvent(e)) return;
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    usernameRef.current?.focus();
                  }
                }}
                placeholder={t('กรอกรหัสผ่าน', 'Enter password')}
                autoComplete="current-password"
                className="w-full min-h-[44px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus:bg-white dark:focus:bg-[#3A3A40] focus:border-[#007AFF] dark:focus:border-[#0A84FF] focus:ring-[3px] focus:ring-[#007AFF]/20 dark:focus:ring-[#0A84FF]/25 transition-all"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="text-[#FF3B30] dark:text-[#FF453A] bg-[#FF3B30]/[0.08] dark:bg-[#FF453A]/[0.14] border border-[#FF3B30]/20 dark:border-[#FF453A]/25 text-xs font-medium text-center py-2.5 px-3 rounded-xl"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] active:scale-[0.99] disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-sm shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28),0_2px_6px_rgba(0,122,255,0.28)]"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {loading
                  ? t('กำลังตรวจสอบ...', 'Signing in...')
                  : t('เข้าสู่ระบบ', 'Sign In')}
              </span>
            </button>
          </form>
        </div>
      </div>

      <footer className="text-center text-xs text-[var(--macos-text-secondary)] py-2">
        {t(
          'ห.จ.ก.ศรีสองสกุลโลหะกิจ · ระบบบริหารราคาสินค้าและใบเสนอราคา',
          'Srisongsakul Lohakit Ltd., Part. · Price List & Quotation System'
        )}
      </footer>
    </div>
  );
};
