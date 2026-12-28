import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, RefreshCw } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  PULL_THRESHOLD_PX,
  areScrollAncestorsAtTop,
  computePullDistance,
  isPullTargetExcluded,
  resolvePullDirectionLock,
  shouldTriggerPullRefresh,
  type PullDirectionLock,
} from '../shared/pullToRefresh';

interface PullToRefreshContainerProps {
  onRefresh: () => void | Promise<unknown>;
  isRefreshing?: boolean;
  className?: string;
  children: React.ReactNode;
}

function isTouchViewportEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 1024) return true;
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

function collectScrollableAncestorsTop(
  target: EventTarget | null,
  boundary: HTMLElement
): number[] {
  const tops: number[] = [];
  let el: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (el) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const style = window.getComputedStyle(el);
      const overflowY = style.overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
        tops.push(el.scrollTop);
      }
    }
    if (el === boundary) break;
    el = el.parentElement;
  }
  return tops;
}

export const PullToRefreshContainer: React.FC<PullToRefreshContainerProps> = ({
  onRefresh,
  isRefreshing = false,
  className = '',
  children,
}) => {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const [pullDistance, setPullDistance] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'pulling' | 'ready' | 'refreshing'>('idle');
  const pullDistanceRef = useRef(0);
  const phaseRef = useRef<'idle' | 'pulling' | 'ready' | 'refreshing'>('idle');

  const updatePull = (dist: number, nextPhase: 'idle' | 'pulling' | 'ready' | 'refreshing') => {
    pullDistanceRef.current = dist;
    phaseRef.current = nextPhase;
    setPullDistance(dist);
    setPhase(nextPhase);
  };

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    let active = false;
    let startX = 0;
    let startY = 0;
    let lock: PullDirectionLock = 'undecided';
    let initialTarget: EventTarget | null = null;
    let refreshTimer: number | null = null;

    const resetGesture = () => {
      active = false;
      lock = 'undecided';
      initialTarget = null;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (phaseRef.current === 'refreshing') return;
      if (!isTouchViewportEnabled()) return;
      if (e.touches.length !== 1) return;

      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      const excluded = isPullTargetExcluded(
        targetEl?.tagName ?? '',
        Boolean(targetEl?.isContentEditable),
        Boolean(targetEl?.closest('[role="dialog"], [aria-modal="true"]'))
      );
      if (excluded) return;

      const tops = collectScrollableAncestorsTop(e.target, node);
      if (!areScrollAncestorsAtTop(tops)) return;

      active = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      lock = 'undecided';
      initialTarget = e.target;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!active || phaseRef.current === 'refreshing') return;
      if (e.touches.length !== 1) {
        resetGesture();
        updatePull(0, 'idle');
        return;
      }

      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      const deltaX = currentX - startX;
      const deltaY = currentY - startY;

      if (lock === 'undecided') {
        const nextLock = resolvePullDirectionLock(deltaX, deltaY);
        if (nextLock === 'horizontal') {
          resetGesture();
          return;
        }
        if (nextLock === 'vertical') {
          // Double-check scroll position right before locking vertical pull
          const tops = collectScrollableAncestorsTop(initialTarget, node);
          if (!areScrollAncestorsAtTop(tops)) {
            resetGesture();
            return;
          }
          lock = 'vertical';
        } else {
          return;
        }
      }

      if (lock === 'vertical') {
        const dist = computePullDistance(deltaY);
        if (dist <= 0) {
          updatePull(0, 'idle');
          return;
        }
        if (e.cancelable) {
          e.preventDefault();
        }
        updatePull(dist, shouldTriggerPullRefresh(dist) ? 'ready' : 'pulling');
      }
    };

    const handleTouchEnd = () => {
      if (!active) return;
      const wasLocked = lock === 'vertical';
      const dist = pullDistanceRef.current;
      resetGesture();

      if (!wasLocked) {
        return;
      }

      if (shouldTriggerPullRefresh(dist)) {
        updatePull(52, 'refreshing');
        const startedAt = Date.now();
        const finish = () => {
          const elapsed = Date.now() - startedAt;
          const remaining = Math.max(0, 520 - elapsed);
          if (refreshTimer) window.clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(() => {
            updatePull(0, 'idle');
          }, remaining);
        };

        try {
          const result = onRefreshRef.current();
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            void Promise.resolve(result).finally(finish);
          } else {
            finish();
          }
        } catch {
          finish();
        }
      } else {
        updatePull(0, 'idle');
      }
    };

    const handleTouchCancel = () => {
      if (!active) return;
      resetGesture();
      if (phaseRef.current !== 'refreshing') {
        updatePull(0, 'idle');
      }
    };

    node.addEventListener('touchstart', handleTouchStart, { passive: true });
    node.addEventListener('touchmove', handleTouchMove, { passive: false });
    node.addEventListener('touchend', handleTouchEnd, { passive: true });
    node.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      node.removeEventListener('touchstart', handleTouchStart);
      node.removeEventListener('touchmove', handleTouchMove);
      node.removeEventListener('touchend', handleTouchEnd);
      node.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);

  const showIndicator = phase !== 'idle' || pullDistance > 0;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD_PX);
  const translateY = showIndicator ? Math.max(-44, pullDistance - 44) : -56;
  const activeSpin = phase === 'refreshing' || (showIndicator && isRefreshing);

  return (
    <div ref={containerRef} className={`relative overscroll-y-contain ${className}`}>
      {/* Floating Pull-to-Refresh Indicator (Mobile & Tablet) */}
      <div
        aria-live="polite"
        aria-hidden={!showIndicator}
        className={`pointer-events-none absolute left-1/2 top-0 z-40 print:hidden ${
          !showIndicator ? 'hidden' : ''
        } ${
          phase === 'pulling' || phase === 'ready'
            ? ''
            : 'transition-transform duration-200 ease-out'
        }`}
        style={{
          transform: `translate3d(-50%, ${translateY}px, 0)`,
          opacity: showIndicator ? Math.min(1, Math.max(0.2, progress * 1.15)) : 0,
        }}
      >
        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-semibold whitespace-nowrap ${
            phase === 'ready' || phase === 'refreshing'
              ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white border-white/20 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.2),0_4px_12px_rgba(15,23,42,0.18),0_1px_3px_rgba(15,23,42,0.12)]'
              : 'macos-chrome-bar text-[#1D1D1F] dark:text-[#F5F5F7] border-[var(--macos-hairline)] shadow-[var(--macos-inner-highlight),var(--macos-shadow-card)]'
          }`}
        >
          {activeSpin ? (
            <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <ArrowDown
              className="w-4 h-4 shrink-0 transition-transform duration-150"
              style={{
                transform: phase === 'ready' ? 'rotate(180deg)' : `rotate(${Math.round(progress * 140)}deg)`,
              }}
            />
          )}
          <span>
            {phase === 'refreshing'
              ? t('กำลังอัปเดตข้อมูล...', 'Refreshing...')
              : phase === 'ready'
                ? t('ปล่อยเพื่อรีเฟรช', 'Release to refresh')
                : t('ดึงลงเพื่อรีเฟรช', 'Pull to refresh')}
          </span>
        </div>
      </div>

      {/* Subtle Content Shift During Pull */}
      <div
        className={`flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden print:block print:overflow-visible ${
          phase === 'pulling' || phase === 'ready'
            ? ''
            : 'transition-transform duration-200 ease-out'
        }`}
        style={{
          transform: pullDistance > 0 ? `translate3d(0, ${Math.min(48, Math.round(pullDistance * 0.55))}px, 0)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};
