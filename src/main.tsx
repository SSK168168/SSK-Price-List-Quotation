import { createRoot } from 'react-dom/client';
import { AppEntry } from './AppEntry.tsx';
import { LanguageProvider } from './contexts/LanguageContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <AppEntry />
  </LanguageProvider>
);
