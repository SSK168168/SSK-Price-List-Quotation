import { createRoot } from 'react-dom/client';
import { AppEntry } from './AppEntry.tsx';
import { LanguageProvider } from './contexts/LanguageContext.tsx';
import './index.css';

// Show overlay scrollbars only while scrolling and hide automatically when idle
const scrollHideTimers = new WeakMap<Element, number>();
document.addEventListener(
  'scroll',
  (event) => {
    const rawTarget = event.target;
    const target =
      rawTarget === document ? document.documentElement : rawTarget instanceof Element ? rawTarget : null;
    if (!target) return;

    target.classList.add('is-scrolling');
    const prevTimer = scrollHideTimers.get(target);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
    }
    const timer = window.setTimeout(() => {
      target.classList.remove('is-scrolling');
      scrollHideTimers.delete(target);
    }, 900);
    scrollHideTimers.set(target, timer);
  },
  { capture: true, passive: true }
);

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <AppEntry />
  </LanguageProvider>
);
