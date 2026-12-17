export interface UndoToastItem {
  id: string;
  message: string;
  actionLabel?: string;
  durationMs: number;
  onUndo: () => void | Promise<void>;
}

export function insertItemAtIndex<T>(list: readonly T[], item: T, index: number): T[] {
  const safeIndex = Math.max(0, Math.min(list.length, Math.floor(index)));
  return [...list.slice(0, safeIndex), item, ...list.slice(safeIndex)];
}

export function removeItemWithSnapshot<T>(
  list: readonly T[],
  predicate: (item: T) => boolean
): { nextList: T[]; removed: T | null; removedIndex: number } {
  const idx = list.findIndex(predicate);
  if (idx === -1) {
    return { nextList: [...list], removed: null, removedIndex: -1 };
  }
  const removed = list[idx];
  const nextList = [...list.slice(0, idx), ...list.slice(idx + 1)];
  return { nextList, removed, removedIndex: idx };
}
