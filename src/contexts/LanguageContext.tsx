import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { normalizeLanguage, type Language } from '../shared/i18n';

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  t: (th: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'th',
  setLang: () => {},
  toggleLang: () => {},
  t: (th) => th,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      return normalizeLanguage(localStorage.getItem('sskLang'));
    } catch {
      return 'th';
    }
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('sskLang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(normalizeLanguage(next));
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'th' ? 'en' : 'th'));
  }, []);

  const t = useCallback(
    (th: string, en: string) => (lang === 'en' ? en : th),
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
