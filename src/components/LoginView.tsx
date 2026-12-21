import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, Moon, Sun, User } from 'lucide-react';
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
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [isWindowActive, setIsWindowActive] = useState(true);

  const usernameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleFocus = () => setIsWindowActive(true);
    const handleBlur = () => setIsWindowActive(false);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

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

  // Interactive Traffic Light handlers
  const handleRedCloseClick = () => {
    setUsername('');
    setPassword('');
    setError('');
    usernameRef.current?.focus();
  };

  const handleYellowMinimizeClick = () => {
    setMinimized((prev) => !prev);
  };

  const handleGreenMaximizeClick = () => {
    usernameRef.current?.focus();
    usernameRef.current?.select();
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden flex flex-col bg-[#E6ECF5] dark:bg-[#0D0E12] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors">
      {/* macOS Sequoia Liquid Glass Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_85%_75%_at_15%_15%,rgba(0,122,255,0.18),transparent_55%),radial-gradient(ellipse_80%_70%_at_85%_85%,rgba(90,200,250,0.14),transparent_55%),radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.65),transparent_75%)] dark:bg-[radial-gradient(ellipse_85%_75%_at_15%_15%,rgba(10,132,255,0.22),transparent_55%),radial-gradient(ellipse_80%_70%_at_85%_85%,rgba(94,92,230,0.16),transparent_55%),radial-gradient(circle_at_50%_50%,rgba(30,30,40,0.65),transparent_80%)]"
      />

      {/* Translucent macOS Menu Bar */}
      <header className="relative z-10 shrink-0 macos-toolbar border-b border-[var(--macos-hairline)] pt-[env(safe-area-inset-top)] px-3 sm:px-5">
        <div className="h-12 flex items-center justify-between gap-2 sm:gap-4 max-w-[1440px] mx-auto">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-[#18191B] ring-1 ring-black/15 dark:ring-white/15 overflow-hidden shrink-0 shadow-xs">
              <img
                src={logoSrc}
                alt="SSK"
                className="w-full h-full object-cover scale-[1.12]"
              />
            </div>
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap truncate sm:hidden">
              SSK
            </span>
            <span className="hidden sm:inline text-[13px] font-semibold tracking-[-0.01em] text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap truncate">
              {t('ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'Srisongsakul Lohakit')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="compact" />
            <LanguageToggle compact />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                isDark
                  ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
                  : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode')
              }
              title={
                isDark
                  ? t('สลับเป็นโหมดสว่าง', 'Switch to Light Mode')
                  : t('สลับเป็นโหมดมืด', 'Switch to Dark Mode')
              }
              className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border border-[var(--macos-hairline)] bg-[var(--macos-surface)]/80 hover:bg-[var(--macos-surface)] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold transition-colors shadow-[var(--macos-inner-highlight),0_1px_2px_rgba(0,0,0,0.05)] cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-[#FFD60A]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#007AFF]" />
              )}
              <span className="hidden sm:inline whitespace-nowrap">
                {isDark ? t('โหมดสว่าง', 'Light Mode') : t('โหมดมืด', 'Dark Mode')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered macOS Sign-In Window */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto scroll-touch flex flex-col justify-between px-4 py-6 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-[412px] mx-auto my-auto">
          <div className="macos-sheet rounded-[20px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.18),0_8px_24px_rgba(0,0,0,0.08)] border border-[var(--macos-hairline)] backdrop-blur-2xl">
            {/* macOS Window Titlebar with Interactive Traffic Lights */}
            <div className="h-10 px-4 border-b border-[var(--macos-hairline)] bg-black/[0.03] dark:bg-white/[0.03] flex items-center justify-between select-none group">
              <div className="flex items-center gap-2">
                {/* Red Close Button */}
                <div className="relative p-1.5 -m-1.5 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleRedCloseClick}
                    title={t('ล้างฟอร์ม (Close/Clear)', 'Clear form')}
                    aria-label={t('ล้างฟอร์ม', 'Clear form')}
                    className={`w-3 h-3 rounded-full border border-black/15 dark:border-white/15 flex items-center justify-center text-[8px] font-bold text-black/70 dark:text-black/80 transition-all cursor-pointer active:scale-95 ${
                      isWindowActive
                        ? 'bg-[#FF5F56] hover:bg-[#FF3B30]'
                        : 'bg-[#D1D1D6] dark:bg-[#636366]'
                    }`}
                  >
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity">×</span>
                  </button>
                </div>

                {/* Yellow Minimize Button */}
                <div className="relative p-1.5 -m-1.5 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleYellowMinimizeClick}
                    title={t('ย่อ/ขยายหน้าต่าง (Minimize)', 'Minimize window')}
                    aria-label={t('ย่อ/ขยายหน้าต่าง', 'Minimize window')}
                    className={`w-3 h-3 rounded-full border border-black/15 dark:border-white/15 flex items-center justify-center text-[8px] font-bold text-black/70 dark:text-black/80 transition-all cursor-pointer active:scale-95 ${
                      isWindowActive
                        ? 'bg-[#FFBD2E] hover:bg-[#FFCC00]'
                        : 'bg-[#D1D1D6] dark:bg-[#636366]'
                    }`}
                  >
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity">−</span>
                  </button>
                </div>

                {/* Green Zoom Button */}
                <div className="relative p-1.5 -m-1.5 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleGreenMaximizeClick}
                    title={t('โฟกัสช่องกรอก (Zoom/Focus)', 'Focus input')}
                    aria-label={t('โฟกัสช่องกรอก', 'Focus input')}
                    className={`w-3 h-3 rounded-full border border-black/15 dark:border-white/15 flex items-center justify-center text-[8px] font-bold text-black/70 dark:text-black/80 transition-all cursor-pointer active:scale-95 ${
                      isWindowActive
                        ? 'bg-[#27C93F] hover:bg-[#34C759]'
                        : 'bg-[#D1D1D6] dark:bg-[#636366]'
                    }`}
                  >
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity">+</span>
                  </button>
                </div>
              </div>

              <span className="text-[12px] font-medium text-[var(--macos-text-secondary)] truncate">
                {t('เข้าสู่ระบบ · SSK Sequoia', 'Sign In · SSK Sequoia')}
              </span>

              <div className="w-14" aria-hidden="true" />
            </div>

            {/* Window Body */}
            <div className={`p-6 sm:p-7 transition-all duration-300 ${minimized ? 'opacity-40 max-h-24 overflow-hidden' : ''}`}>
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-[80px] h-[80px] rounded-full bg-[#18191B] ring-2 ring-white/90 dark:ring-white/20 shadow-[0_10px_28px_rgba(0,0,0,0.2)] overflow-hidden mb-3.5">
                  <img
                    src={logoSrc}
                    alt={t('SSK โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ', 'SSK Logo - Srisongsakul Lohakit')}
                    className="w-full h-full object-cover scale-[1.14]"
                  />
                </div>
                <h1 className="text-[21px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-[-0.025em] leading-snug">
                  {t('เข้าสู่ระบบ', 'Sign In')}
                </h1>
                <p className="text-[var(--macos-text-secondary)] text-xs sm:text-[13px] mt-0.5">
                  {t(
                    'ห.จ.ก.ศรีสองสกุลโลหะกิจ',
                    'Srisongsakul Lohakit Ltd., Part.'
                  )}
                </p>
              </div>

              <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="space-y-4">
                <div className="macos-inset-group overflow-hidden divide-y divide-[var(--macos-hairline)] shadow-xs">
                  <div className="px-3.5 py-2.5 bg-[#F2F2F7]/80 dark:bg-[#323236]/90 focus-within:bg-white dark:focus-within:bg-[#3A3A40] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#007AFF]/45 dark:focus-within:ring-[#0A84FF]/50 transition-colors">
                    <label
                      htmlFor="login-username"
                      className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                    >
                      {t('ชื่อผู้ใช้งาน (Username)', 'Username')}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <User className="w-4 h-4 text-[var(--macos-text-secondary)] shrink-0" />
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
                        className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus-visible:shadow-none"
                      />
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 bg-[#F2F2F7]/80 dark:bg-[#323236]/90 focus-within:bg-white dark:focus-within:bg-[#3A3A40] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#007AFF]/45 dark:focus-within:ring-[#0A84FF]/50 transition-colors">
                    <label
                      htmlFor="login-password"
                      className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1"
                    >
                      {t('รหัสผ่าน (Password)', 'Password')}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-[var(--macos-text-secondary)] shrink-0" />
                      <input
                        ref={passwordRef}
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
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
                        className="w-full min-h-[34px] bg-transparent text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[var(--macos-text-secondary)] focus:outline-none focus-visible:shadow-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? t('ซ่อนรหัสผ่าน', 'Hide password')
                            : t('แสดงรหัสผ่าน', 'Show password')
                        }
                        className="shrink-0 p-1.5 rounded-lg text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="text-[#D70015] dark:text-[#FF453A] bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.15] border border-[#FF3B30]/20 dark:border-[#FF453A]/25 text-xs font-medium text-center py-2.5 px-3 rounded-xl"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] active:scale-[0.99] disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-[12px] transition-all flex items-center justify-center gap-2 text-sm shadow-[inset_0_0.5px_0_rgba(255,255,255,0.35),0_3px_10px_rgba(0,122,255,0.32)] cursor-pointer"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {loading
                      ? t('กำลังตรวจสอบ...', 'Signing in...')
                      : t('เข้าสู่ระบบ', 'Sign In')}
                  </span>
                </button>

                <p className="hidden sm:block text-center text-[11px] text-[var(--macos-text-secondary)]">
                  {t('กด Enter เพื่อเข้าสู่ระบบ · Esc เพื่อล้างข้อมูล', 'Press Enter to sign in · Esc to clear')}
                </p>
              </form>
            </div>
          </div>
        </div>

        <footer className="text-center text-[11px] text-[var(--macos-text-secondary)] pt-4 pb-1">
          {t(
            'ห.จ.ก.ศรีสองสกุลโลหะกิจ · ระบบบริหารราคาสินค้าและใบเสนอราคา',
            'Srisongsakul Lohakit Ltd., Part. · Price List & Quotation System'
          )}
        </footer>
      </main>
    </div>
  );
};
