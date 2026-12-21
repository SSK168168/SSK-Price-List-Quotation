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
      className={`inline-flex items-center rounded-full bg-black/[0.07] dark:bg-white/[0.10] border border-black/[0.10] dark:border-white/[0.10] p-0.5 shrink-0 ${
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
            ? 'bg-white text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.14)] dark:bg-[#636366] dark:text-[#F5F5F7]'
            : 'text-[#6E6E73] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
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
            ? 'bg-white text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.14)] dark:bg-[#636366] dark:text-[#F5F5F7]'
            : 'text-[#6E6E73] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
        }`}
      >
        EN
      </button>
    </div>
  );
};
