export function clampSwipeOffset(dx: number, maxSwipeWidth: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(maxSwipeWidth) || maxSwipeWidth <= 0) {
    return 0;
  }
  if (dx >= 0) return 0;
  return Math.max(-maxSwipeWidth, dx);
}

export function shouldLockHorizontalSwipe(dx: number, dy: number): boolean {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  return absX > 10 && absX > absY * 1.25;
}

export function resolveSwipeSnap(
  offsetX: number,
  maxSwipeWidth: number,
  wasOpen: boolean
): number {
  if (!Number.isFinite(offsetX) || maxSwipeWidth <= 0) return 0;
  const openThreshold = wasOpen ? maxSwipeWidth * 0.65 : maxSwipeWidth * 0.35;
  return Math.abs(offsetX) >= openThreshold ? -maxSwipeWidth : 0;
}
