import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  A4_SHEET_MIN_HEIGHT_PX,
  A4_SHEET_WIDTH_PX,
  computeA4PreviewScale,
} from '../shared/responsiveLayout';

interface ResponsiveA4PreviewProps {
  children: React.ReactNode;
}

export const ResponsiveA4Preview: React.FC<ResponsiveA4PreviewProps> = ({
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(A4_SHEET_WIDTH_PX);
  const [sheetHeight, setSheetHeight] = useState<number>(A4_SHEET_MIN_HEIGHT_PX);
  const [actualSizeMode, setActualSizeMode] = useState(false);

  useEffect(() => {
    const containerEl = containerRef.current;
    const sheetEl = sheetRef.current;
    if (!containerEl) return;

    const updateSizes = () => {
      const nextWidth = containerEl.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
      if (sheetEl) {
        const nextHeight = sheetEl.scrollHeight || sheetEl.offsetHeight;
        if (nextHeight > 0) {
          setSheetHeight(nextHeight);
        }
      }
    };

    updateSizes();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSizes);
      return () => window.removeEventListener('resize', updateSizes);
    }

    const observer = new ResizeObserver(() => {
      updateSizes();
    });
    observer.observe(containerEl);
    if (sheetEl) {
      observer.observe(sheetEl);
    }
    return () => observer.disconnect();
  }, [children]);

  const fitScale = computeA4PreviewScale(containerWidth, A4_SHEET_WIDTH_PX);
  const isScaledDown = fitScale < 0.99;
  const effectiveScale = actualSizeMode ? 1 : fitScale;
  const scaledWidth = Math.round(A4_SHEET_WIDTH_PX * effectiveScale);
  const scaledHeight = Math.ceil(sheetHeight * effectiveScale);

  return (
    <div className="w-full space-y-2">
      {isScaledDown && (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="tabular-nums">
            ย่อขนาดเอกสารให้พอดีหน้าจอ ({Math.round(effectiveScale * 100)}%)
          </span>
          <button
            type="button"
            onClick={() => setActualSizeMode((prev) => !prev)}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#16325C] dark:text-sky-300"
          >
            {actualSizeMode ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>ย่อพอดีจอ</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>ดูขนาดจริง 100%</span>
              </>
            )}
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        className={`w-full ${actualSizeMode ? 'overflow-x-auto scroll-touch pb-2' : 'overflow-hidden'}`}
      >
        <div
          className="mx-auto shadow-lg border border-slate-300 bg-white"
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
          }}
        >
          <div
            ref={sheetRef}
            style={{
              width: `${A4_SHEET_WIDTH_PX}px`,
              transform: `scale(${effectiveScale})`,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};
