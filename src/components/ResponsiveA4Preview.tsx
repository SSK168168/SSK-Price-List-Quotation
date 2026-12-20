import React, { useEffect, useRef, useState } from 'react';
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

  const effectiveScale = computeA4PreviewScale(containerWidth, A4_SHEET_WIDTH_PX);
  const scaledWidth = Math.round(A4_SHEET_WIDTH_PX * effectiveScale);
  const scaledHeight = Math.ceil(sheetHeight * effectiveScale);

  return (
    <div className="w-full">
      <div ref={containerRef} className="w-full overflow-hidden">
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
