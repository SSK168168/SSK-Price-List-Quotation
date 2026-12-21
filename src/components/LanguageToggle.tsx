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
      className={`inline-flex items-center rounded-full bg-black/[0.06] dark:bg-white/[0.09] border border-[var(--macos-hairline)] p-0.5 shrink-0 ${
        compact ? 'min-h-[36px]' : 'min-h-[38px]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLang('th')}
        aria-pressed={lang === 'th'}
        aria-label="ภาษาไทย (Thai)"
        className={`rounded-full font-semibold tracking-wide transition-all leading-none ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'th'
            ? 'bg-white text-[#1D1D1F] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.5),0_1px_2px_rgba(0,0,0,0.14)] dark:bg-[#48484E] dark:text-[#F5F5F7] dark:shadow-[inset_0_0.5px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(0,0,0,0.3)]'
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
        className={`rounded-full font-semibold tracking-wide transition-all leading-none ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[11px]'
        } ${
          lang === 'en'
            ? 'bg-white text-[#1D1D1F] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.5),0_1px_2px_rgba(0,0,0,0.14)] dark:bg-[#48484E] dark:text-[#F5F5F7] dark:shadow-[inset_0_0.5px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(0,0,0,0.3)]'
            : 'text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
        }`}
      >
        EN
      </button>
    </div>
  );
};
