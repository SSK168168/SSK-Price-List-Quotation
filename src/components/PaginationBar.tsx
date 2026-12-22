import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface PaginationBarProps {
  safePage: number;
  totalPages: number;
  totalItems: number;
  startItem: number;
  endItem: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  safePage,
  totalPages,
  totalItems,
  startItem,
  endItem,
  onPageChange,
  itemLabel,
}) => {
  const { t } = useLanguage();
  const unitLabel = itemLabel ?? t('รายการ', 'items');

  return (
    <div
      data-testid="pagination-bar"
      className="shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 bg-white/40 dark:bg-white/[0.03] backdrop-blur-xl border-t border-[var(--macos-hairline-subtle)] flex flex-col sm:flex-row items-center justify-between gap-1.5 sm:gap-2 text-xs text-[var(--macos-text-secondary)]"
    >
      <span className="tabular-nums">
        {t('แสดง', 'Showing')} {startItem.toLocaleString('en-US')} -{' '}
        {endItem.toLocaleString('en-US')} {t('จากทั้งหมด', 'of')}{' '}
        {totalItems.toLocaleString('en-US')} {unitLabel}
      </span>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label={t('หน้าก่อนหน้า', 'Previous page')}
            className="min-h-[36px] inline-flex items-center justify-center gap-1 px-3.5 py-1 rounded-full macos-glass-btn text-[#1D1D1F] dark:text-[#F5F5F7] font-medium disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>{t('ก่อนหน้า', 'Prev')}</span>
          </button>
          <span className="px-2 font-semibold tabular-nums whitespace-nowrap text-[#1D1D1F] dark:text-[#F5F5F7]">
            {t('หน้า', 'Page')} {safePage.toLocaleString('en-US')} /{' '}
            {totalPages.toLocaleString('en-US')}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            aria-label={t('หน้าถัดไป', 'Next page')}
            className="min-h-[36px] inline-flex items-center justify-center gap-1 px-3.5 py-1 rounded-full macos-glass-btn text-[#1D1D1F] dark:text-[#F5F5F7] font-medium disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <span>{t('ถัดไป', 'Next')}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
