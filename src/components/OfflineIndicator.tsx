import React from 'react';
import { WifiOff } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-full bg-[#FF9500]/92 dark:bg-[#FF9F0A]/92 backdrop-blur-lg border border-white/20 px-3.5 py-2 text-xs font-semibold text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.18),0_4px_14px_rgba(15,23,42,0.18),0_1px_3px_rgba(15,23,42,0.12)] print:hidden"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {t(
          'โหมดออฟไลน์ — กำลังแสดงข้อมูลที่แคชไว้',
          'Offline Mode — Using cached data'
        )}
      </span>
    </div>
  );
};
