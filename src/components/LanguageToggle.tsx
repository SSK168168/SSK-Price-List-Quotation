import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';

interface LanguageToggleProps {
  compact?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ compact = false }) => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label={lang === 'en' ? 'Language selector' : 'ตัวเลือกภาษา'}
      className={`inline-flex items-center rounded-full bg-black/[0.05] dark:bg-white/[0.07] border border-[var(--macos-hairline)] p-[3px] shrink-0 ${
        compact ? 'min-h-[36px]' : 'min-h-[38px]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLang('th')}
        aria-pressed={lang === 'th'}
        aria-label="ภาษาไทย (Thai)"
        className={`rounded-full font-semibold tracking-wide transition-[background-color,color,box-shadow,transform] duration-150 leading-none cursor-pointer active:scale-[0.96] ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'th'
            ? 'bg-white/95 text-[#1D1D1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_3px_rgba(15,23,42,0.08),0_2px_6px_rgba(15,23,42,0.06)] dark:bg-white/[0.15] dark:text-[#F5F5F7] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_6px_rgba(0,0,0,0.32)]'
            : 'text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
        }`}
      >
        TH
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        aria-label="English"
        className={`rounded-full font-semibold tracking-wide transition-[background-color,color,box-shadow,transform] duration-150 leading-none cursor-pointer active:scale-[0.96] ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'en'
            ? 'bg-white/95 text-[#1D1D1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_3px_rgba(15,23,42,0.08),0_2px_6px_rgba(15,23,42,0.06)] dark:bg-white/[0.15] dark:text-[#F5F5F7] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_6px_rgba(0,0,0,0.32)]'
            : 'text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
        }`}
      >
        EN
      </button>
    </div>
  );
};
