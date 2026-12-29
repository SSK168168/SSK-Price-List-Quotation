import React, { useEffect, useRef, useState } from 'react';
import {
  clampSwipeOffset,
  resolveSwipeSnap,
  shouldLockHorizontalSwipe,
} from '../shared/swipeMath';

export interface SwipeActionItem {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'danger' | 'primary' | 'neutral';
  disabled?: boolean;
}

interface SwipeableRowProps {
  children: React.ReactNode;
  actions: SwipeActionItem[];
  className?: string;
  actionWidth?: number;
  disabled?: boolean;
}

export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  children,
  actions,
  className = '',
  actionWidth = 72,
  disabled = false,
}) => {
  const activeActions = actions.filter((a) => !a.disabled);
  const maxWidth = activeActions.length * actionWidth;

  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const startPointRef = useRef<{ x: number; y: number; baseOffset: number } | null>(null);
  const lockModeRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didDragRef = useRef(false);
  const dragResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
      }
    };
  }, []);
  const currentOffsetRef = useRef(0);

  useEffect(() => {
    currentOffsetRef.current = offsetX;
  }, [offsetX]);

  useEffect(() => {
    if (offsetX === 0) return;
    const handleOutside = (e: PointerEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOffsetX(0);
      }
    };
    document.addEventListener('pointerdown', handleOutside, { passive: true });
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [offsetX]);

  if (disabled || activeActions.length === 0) {
    return <div className={className}>{children}</div>;
  }

  const getToneClass = (tone: SwipeActionItem['tone']) => {
    if (tone === 'danger') {
      return 'bg-[#FF3B30] text-white hover:bg-[#E0342B] active:bg-[#C92D23] dark:bg-[#FF453A] dark:hover:bg-[#FF6961]';
    }
    if (tone === 'primary') {
      return 'bg-[#007AFF] text-white hover:bg-[#006BE0] active:bg-[#005CC4] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF]';
    }
    return 'bg-[#48484A] text-white hover:bg-[#3A3A3C] active:bg-[#2C2C2E]';
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    startPointRef.current = {
      x: t.clientX,
      y: t.clientY,
      baseOffset: currentOffsetRef.current,
    };
    lockModeRef.current = 'none';
    didDragRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!startPointRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startPointRef.current.x;
    const dy = t.clientY - startPointRef.current.y;

    if (lockModeRef.current === 'none') {
      if (shouldLockHorizontalSwipe(dx, dy)) {
        lockModeRef.current = 'horizontal';
        setDragging(true);
      } else if (Math.abs(dy) > 10) {
        lockModeRef.current = 'vertical';
        return;
      } else {
        return;
      }
    }

    if (lockModeRef.current === 'horizontal') {
      didDragRef.current = true;
      const next = clampSwipeOffset(startPointRef.current.baseOffset + dx, maxWidth);
      setOffsetX(next);
    }
  };

  const finishSwipe = () => {
    if (lockModeRef.current === 'horizontal') {
      const wasOpen = (startPointRef.current?.baseOffset ?? 0) < -maxWidth * 0.25;
      const snapped = resolveSwipeSnap(currentOffsetRef.current, maxWidth, wasOpen);
      setOffsetX(snapped);
    }
    setDragging(false);
    startPointRef.current = null;
    lockModeRef.current = 'none';
    if (didDragRef.current) {
      if (dragResetTimerRef.current !== null) {
        window.clearTimeout(dragResetTimerRef.current);
      }
      dragResetTimerRef.current = window.setTimeout(() => {
        dragResetTimerRef.current = null;
        didDragRef.current = false;
      }, 80);
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didDragRef.current) {
      e.preventDefault();
      e.stopPropagation();
    } else if (offsetX < 0) {
      // Tapping the foreground content when open closes the swipe tray cleanly
      e.preventDefault();
      e.stopPropagation();
      setOffsetX(0);
    }
  };

  const trayVisible = dragging || offsetX < 0;

  return (
    <div
      ref={rootRef}
      data-swipe-row="true"
      className={`relative overflow-hidden ${className}`}
      style={{ touchAction: 'pan-y' }}
    >
      <div
        className={`absolute inset-y-0 right-0 flex items-stretch transition-opacity duration-150 ${
          trayVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        style={{ width: `${maxWidth}px` }}
        aria-hidden={!trayVisible}
      >
        {activeActions.map((act, idx) => (
          <button
            key={`${act.label}-${idx}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOffsetX(0);
              act.onClick();
            }}
            style={{ width: `${actionWidth}px` }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors cursor-pointer ${getToneClass(
              act.tone
            )}`}
          >
            {act.icon}
            <span className="truncate max-w-full px-1">{act.label}</span>
          </button>
        ))}
      </div>

      <div
        data-swipe-foreground="true"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishSwipe}
        onTouchCancel={finishSwipe}
        onClickCapture={handleClickCapture}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="relative z-10 rounded-[inherit] bg-[var(--macos-surface)] will-change-transform"
      >
        {children}
      </div>
    </div>
  );
};
