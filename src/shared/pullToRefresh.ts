export const PULL_THRESHOLD_PX = 58;
export const PULL_MAX_PX = 96;
export const PULL_DAMPING = 0.5;
export const PULL_ACTIVATION_DELTA_PX = 8;

export type PullDirectionLock = 'vertical' | 'horizontal' | 'undecided';

/**
 * Computes damped pull distance with a soft rubber-band cap so dragging feels natural on touch screens.
 */
export function computePullDistance(rawDeltaY: number): number {
  if (!Number.isFinite(rawDeltaY) || rawDeltaY <= 0) return 0;
  const linear = rawDeltaY * PULL_DAMPING;
  if (linear <= PULL_THRESHOLD_PX) {
    return Math.round(linear * 10) / 10;
  }
  const extra = linear - PULL_THRESHOLD_PX;
  const resisted = PULL_THRESHOLD_PX + extra / (1 + extra / 38);
  return Math.round(Math.min(PULL_MAX_PX, resisted) * 10) / 10;
}

/**
 * Resolves touch intent early so horizontal swipes (e.g. SwipeableRow, wide tables) are never blocked.
 */
export function resolvePullDirectionLock(
  deltaX: number,
  deltaY: number
): PullDirectionLock {
  const absX = Math.abs(deltaX);
  if (deltaY > PULL_ACTIVATION_DELTA_PX && deltaY > absX * 1.25) {
    return 'vertical';
  }
  if (absX > PULL_ACTIVATION_DELTA_PX && absX >= deltaY) {
    return 'horizontal';
  }
  if (deltaY < -PULL_ACTIVATION_DELTA_PX) {
    return 'horizontal';
  }
  return 'undecided';
}

export function shouldTriggerPullRefresh(pullDistance: number): boolean {
  return Number.isFinite(pullDistance) && pullDistance >= PULL_THRESHOLD_PX;
}

export function isPullTargetExcluded(
  tagName: string,
  isContentEditable: boolean,
  insideDialog: boolean
): boolean {
  if (insideDialog || isContentEditable) return true;
  const upper = String(tagName || '').toUpperCase();
  return (
    upper === 'INPUT' ||
    upper === 'TEXTAREA' ||
    upper === 'SELECT' ||
    upper === 'OPTION'
  );
}

/**
 * Ensures every scrollable container along the touch path is scrolled to the very top.
 */
export function areScrollAncestorsAtTop(scrollTops: readonly number[]): boolean {
  return scrollTops.every((top) => !Number.isFinite(top) || top <= 1);
}
