import React from 'react';
import { PageId } from '../shared/types';

interface PageLoadingSkeletonProps {
  activePage: PageId;
}

export const PageLoadingSkeleton: React.FC<PageLoadingSkeletonProps> = ({ activePage }) => {
  const showKpiStrip =
    activePage === 'products' ||
    activePage === 'history' ||
    activePage === 'backorder-records' ||
    activePage === 'customers';

  return (
    <div
      className="space-y-4 animate-page-enter"
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล..."
    >
      {/* Top toolbar skeleton */}
      <div className="bg-white dark:bg-[#2C2C2E] rounded-[18px] border border-black/[0.06] dark:border-white/[0.08] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2 flex-1">
            <div className="h-5 w-44 rounded-lg bg-black/[0.07] dark:bg-white/[0.10] animate-pulse" />
            <div className="h-3.5 w-64 max-w-full rounded-lg bg-black/[0.04] dark:bg-white/[0.06] animate-pulse" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-28 rounded-xl bg-black/[0.07] dark:bg-white/[0.10] animate-pulse" />
            <div className="h-9 w-24 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] animate-pulse" />
          </div>
        </div>
      </div>

      {/* Optional compact summary metrics strip matching list pages */}
      {showKpiStrip && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#2C2C2E] rounded-[18px] border border-black/[0.06] dark:border-white/[0.08] p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-2"
            >
              <div className="h-3 w-20 rounded bg-black/[0.04] dark:bg-white/[0.06] animate-pulse" />
              <div className="h-6 w-16 rounded-lg bg-black/[0.07] dark:bg-white/[0.10] animate-pulse" />
            </div>
          ))}
        </div>
      )}

      {/* Search + table/card list skeleton */}
      <div className="bg-white dark:bg-[#2C2C2E] rounded-[18px] border border-black/[0.06] dark:border-white/[0.08] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="h-10 flex-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] animate-pulse" />
          <div className="h-10 w-full sm:w-44 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] animate-pulse" />
        </div>

        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] pt-1">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] animate-pulse shrink-0" />
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="h-3.5 w-3/5 max-w-[260px] rounded bg-black/[0.07] dark:bg-white/[0.10] animate-pulse" />
                  <div className="h-3 w-2/5 max-w-[180px] rounded bg-black/[0.04] dark:bg-white/[0.06] animate-pulse" />
                </div>
              </div>
              <div className="h-7 w-20 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] animate-pulse shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
