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
      className={`inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-0.5 shrink-0 ${
        compact ? 'min-h-[36px]' : 'min-h-[38px]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLang('th')}
        aria-pressed={lang === 'th'}
        aria-label="ภาษาไทย (Thai)"
        className={`rounded-md font-bold tracking-wider transition-colors leading-none ${
          compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-1.5 text-[11px]'
        } ${
          lang === 'th'
            ? 'bg-[#16325C] text-white dark:bg-sky-600'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        TH
      </button>
      <span
        className="w-px h-3.5 bg-slate-200 dark:bg-slate-700 mx-0.5"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        aria-label="English"
        className={`rounded-md font-bold tracking-wider transition-colors leading-none ${
          compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-1.5 text-[11px]'
        } ${
          lang === 'en'
            ? 'bg-[#16325C] text-white dark:bg-sky-600'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        EN
      </button>
    </div>
  );
};
