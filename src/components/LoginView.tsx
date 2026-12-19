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
    <div className="h-dvh overflow-y-auto scroll-touch flex flex-col justify-between bg-[#F4F6F9] dark:bg-[#0B111B] text-slate-900 dark:text-slate-100 p-4 sm:p-6 transition-colors">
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
          className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#111A29] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#16325C]" />}
          <span>{isDark ? t('โหมดสว่าง', 'Light Mode') : t('โหมดมืด', 'Dark Mode')}</span>
        </button>
      </div>

      <div className="w-full max-w-md mx-auto my-auto">
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-[#18191B] ring-2 ring-amber-500/45 shadow-md overflow-hidden mb-4">
              <img
                src={logoSrc}
                alt={t('SSK โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'SSK Logo - Srisongsakul Lohakit')}
                className="w-full h-full object-cover scale-[1.14]"
              />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {t('เข้าสู่ระบบ', 'Sign In')}
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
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
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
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
                className="w-full min-h-[44px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#16325C] dark:focus:border-sky-400 transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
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
                className="w-full min-h-[44px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#16325C] dark:focus:border-sky-400 transition-colors"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-medium text-center py-2.5 px-3 rounded-lg"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm"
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

      <footer className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
        {t(
          'ห.จ.ก.ศรีสองสกุลโลหะกิจ · ระบบบริหารราคาสินค้าและใบเสนอราคา',
          'Srisongsakul Lohakit Ltd., Part. · Price List & Quotation System'
        )}
      </footer>
    </div>
  );
};
