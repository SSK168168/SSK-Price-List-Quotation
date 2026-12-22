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
      className={`inline-flex items-center rounded-full bg-black/[0.055] dark:bg-white/[0.08] border border-[var(--macos-hairline)] p-[3px] shrink-0 backdrop-blur-xl ${
        compact ? 'min-h-[36px]' : 'min-h-[38px]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLang('th')}
        aria-pressed={lang === 'th'}
        aria-label="ภาษาไทย (Thai)"
        className={`rounded-full font-semibold tracking-wide transition-all duration-150 leading-none cursor-pointer ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'th'
            ? 'bg-white/95 text-[#1D1D1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_6px_rgba(15,35,75,0.12)] dark:bg-white/[0.18] dark:text-[#F5F5F7] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(0,0,0,0.35)]'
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
        className={`rounded-full font-semibold tracking-wide transition-all duration-150 leading-none cursor-pointer ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'en'
            ? 'bg-white/95 text-[#1D1D1F] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_6px_rgba(15,35,75,0.12)] dark:bg-white/[0.18] dark:text-[#F5F5F7] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(0,0,0,0.35)]'
            : 'text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
        }`}
      >
        EN
      </button>
    </div>
  );
};
