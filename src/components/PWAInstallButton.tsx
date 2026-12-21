import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Monitor,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  computeGitHubPagesAppUrl,
  resolvePublicAssetUrl,
} from '../shared/gasRemoteHelpers';
import { useBackHandler } from '../hooks/useBackHandler';

interface PWAInstallButtonProps {
  variant?: 'header' | 'compact' | 'menu-item';
  onActionTaken?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onActionTaken,
}) => {
  const { t } = useLanguage();
  const { isInstalled, isGas, isIOS, installMode, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useBackHandler(guideOpen, () => setGuideOpen(false));

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guideOpen]);

  // Automatically suppress button when already running in standalone app mode
  if (isInstalled) {
    return null;
  }

  const logoSrc = resolvePublicAssetUrl(
    '/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg',
    import.meta.env.BASE_URL
  );
  const browserAppUrl =
    typeof window !== 'undefined' && !isGas
      ? computeGitHubPagesAppUrl(window.location.origin, import.meta.env.BASE_URL)
      : null;
  const shareUrl = isGas ? null : browserAppUrl;

  const handleClick = async () => {
    if (installMode === 'native') {
      const accepted = await install();
      onActionTaken?.();
      if (!accepted) {
        return;
      }
      return;
    }
    setCopied(false);
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors when blocked by iframe policy
    }
  };

  const buttonNode =
    variant === 'menu-item' ? (
      <button
        type="button"
        onClick={handleClick}
        aria-label={t('ติดตั้งแอปบนอุปกรณ์', 'Install App')}
        className="w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] active:bg-black/[0.04] dark:active:bg-white/[0.06]"
      >
        <Download className="w-5 h-5 text-[#007AFF] dark:text-[#0A84FF]" />
        <span>{t('ติดตั้งแอป', 'Install App')}</span>
      </button>
    ) : variant === 'compact' ? (
      <button
        type="button"
        onClick={handleClick}
        aria-label={t('ติดตั้งแอปลงเครื่อง', 'Install App')}
        title={t('ติดตั้งแอปลงเครื่อง', 'Install App')}
        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--macos-hairline)] macos-toolbar text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:bg-white dark:hover:bg-[#323236] transition-colors shadow-[var(--macos-inner-highlight),0_1px_2px_rgba(0,0,0,0.05)]"
      >
        <Download className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
        <span>{t('ติดตั้งแอป', 'Install App')}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleClick}
        aria-label={t('ติดตั้งแอปลงเครื่อง', 'Install App')}
        title={t('ติดตั้งแอปลงเครื่อง / Google Chrome', 'Install App / Google Chrome')}
        className="hidden sm:inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-full border border-[#007AFF]/30 dark:border-[#0A84FF]/35 bg-[#007AFF]/[0.09] dark:bg-[#0A84FF]/[0.16] text-xs font-semibold text-[#007AFF] dark:text-[#409CFF] hover:bg-[#007AFF]/[0.14] dark:hover:bg-[#0A84FF]/[0.24] transition-colors"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden lg:inline whitespace-nowrap">
          {t('ติดตั้งแอป', 'Install App')}
        </span>
      </button>
    );

  return (
    <>
      {buttonNode}

      {guideOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 print:hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
          >
            <div
              className="fixed inset-0"
              onClick={() => {
                setGuideOpen(false);
                onActionTaken?.();
              }}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md max-h-full flex flex-col overflow-hidden macos-sheet animate-modal-enter">
              <div className="shrink-0 px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--macos-hairline)] flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#18191B] ring-1 ring-black/15 dark:ring-white/15 overflow-hidden shrink-0">
                    <img
                      src={logoSrc}
                      alt="SSK"
                      className="w-full h-full object-cover scale-[1.1]"
                    />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="pwa-install-guide-title"
                      className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate"
                    >
                      {t('ติดตั้งแอป SSK', 'Install SSK App')}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[var(--macos-text-secondary)] leading-snug">
                      {isGas
                        ? t(
                            'ติดตั้งเว็บแอป Google Apps Script เป็นหน้าต่างแอปแยก',
                            'Install Google Apps Script Web App as a standalone app'
                          )
                        : t(
                            'เปิดใช้งานแบบเต็มจอเหมือนโปรแกรมบนเครื่องและมือถือ',
                            'Launch full-screen on desktop and mobile'
                          )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGuideOpen(false);
                    onActionTaken?.();
                  }}
                  aria-label={t('ปิดหน้าต่างแนะนำการติดตั้ง', 'Close install guide')}
                  className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] hover:bg-black/[0.05] dark:hover:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-4 sm:p-5 space-y-3.5">

            {shareUrl && (
              <div className="rounded-xl bg-[#F2F2F7] dark:bg-white/[0.04] border border-[var(--macos-hairline)] p-3 space-y-2">
                <div className="text-[11px] font-semibold text-[var(--macos-text-secondary)]">
                  {t('ลิงก์สำหรับติดตั้งแอป', 'App Installation URL')}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label={t('ลิงก์แอป', 'App URL')}
                    className="flex-1 min-w-0 bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#1D1D1F] dark:text-[#F5F5F7] select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="shrink-0 min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] text-white text-xs font-semibold transition-colors shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('คัดลอกแล้ว', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('คัดลอก', 'Copy')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 text-xs text-[#1D1D1F]/85 dark:text-[#F5F5F7]/85">
              {!isIOS && (
                <div className="rounded-xl bg-[#F5F5F7]/70 dark:bg-white/[0.04] border border-[var(--macos-hairline)] p-3 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <Monitor className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>{t('Google Chrome / Edge (คอมพิวเตอร์)', 'Google Chrome / Edge (Desktop)')}</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-[var(--macos-text-secondary)] leading-relaxed">
                    <li>
                      {t(
                        'เปิดลิงก์เว็บแอปด้านบนในเบราว์เซอร์ Google Chrome',
                        'Open the web app link above in Google Chrome'
                      )}
                    </li>
                    <li>
                      {t(
                        'กดปุ่ม ⋮ มุมขวาบน → Cast, save, and share (ส่ง, บันทึก และแชร์)',
                        'Click ⋮ top-right → Cast, save, and share'
                      )}
                    </li>
                    <li>
                      {t(
                        'เลือก Install page as app... (หรือ Create shortcut แล้วติ๊ก Open as window)',
                        'Select Install page as app... (or Create shortcut and check Open as window)'
                      )}
                    </li>
                  </ol>
                </div>
              )}

              <div className="rounded-xl bg-[#F5F5F7]/70 dark:bg-white/[0.04] border border-[var(--macos-hairline)] p-3 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {isIOS ? (
                    <Share className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  )}
                  <span>
                    {isIOS
                      ? t('iPhone / iPad (Safari)', 'iPhone / iPad (Safari)')
                      : t('มือถือ Android & iPhone / iPad', 'Mobile (Android Chrome & iOS Safari)')}
                  </span>
                </div>
                {isIOS ? (
                  <div className="space-y-2">
                    <ol className="list-decimal list-inside space-y-1 text-[var(--macos-text-secondary)] leading-relaxed">
                      <li>
                        {t(
                          'เปิดลิงก์เว็บแอปด้วยเบราว์เซอร์ Safari',
                          'Open the web app URL in Safari'
                        )}
                      </li>
                      <li>
                        {t(
                          'แตะปุ่ม แชร์ (Share) ที่แถบเครื่องมือด้านล่าง',
                          'Tap the Share button in Safari toolbar'
                        )}
                      </li>
                      <li>
                        {t(
                          'เลื่อนลงแล้วเลือก เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)',
                          'Scroll down and tap Add to Home Screen'
                        )}
                      </li>
                    </ol>
                    {isGas && (
                      <div className="pt-1.5 border-t border-[var(--macos-hairline)] space-y-1.5">
                        <p className="text-[11px] text-[var(--macos-text-secondary)]">
                          {t(
                            'หมายเหตุ iPhone/iPad: หากเพิ่มจากลิงก์ Google Apps Script แล้วต้องการโลโก้ SSK ให้บันทึกรูปด้านล่างแล้วสร้างทางลัดในแอป "คำสั่งลัด" (Shortcuts → เปิด URL)',
                            'iPhone/iPad tip: save the SSK logo below and attach it via Apple Shortcuts (Open URL) when using a Google Apps Script link.'
                          )}
                        </p>
                        <a
                          href={logoSrc}
                          download="ssk-quote-logo.jpg"
                          rel="noopener"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] hover:bg-[#E5E5EA] dark:hover:bg-[#3E3E44] text-[11px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('บันทึกรูปโลโก้ SSK', 'Download SSK Logo')}</span>
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <ul className="space-y-1 text-[var(--macos-text-secondary)] leading-relaxed">
                    <li>
                      <strong>Android (Chrome):</strong>{' '}
                      {t(
                        'แตะเมนู ⋮ มุมขวาบน → เลือก เพิ่มลงในหน้าจอหลัก (Add to Home screen / Install app)',
                        'Tap ⋮ top-right → Add to Home screen / Install app'
                      )}
                    </li>
                    <li>
                      <strong>iPhone / iPad (Safari):</strong>{' '}
                      {t(
                        'แตะปุ่ม แชร์ (Share) → เลือก เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)',
                        'Tap Share → Add to Home Screen'
                      )}
                    </li>
                  </ul>
                )}
              </div>
            </div>

              </div>
              <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#F5F5F7]/75 dark:bg-[#1E1E22]/75 border-t border-[var(--macos-hairline)]">
                <button
                  type="button"
                  onClick={() => {
                    setGuideOpen(false);
                    onActionTaken?.();
                  }}
                  className="w-full min-h-[42px] rounded-full bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors"
                >
                  {t('ปิดหน้าต่าง', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
