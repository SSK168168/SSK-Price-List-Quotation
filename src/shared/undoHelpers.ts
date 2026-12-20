export interface UndoToastItem {
  id: string;
  message: string;
  messageTh?: string;
  messageEn?: string;
  actionLabel?: string;
  actionLabelTh?: string;
  actionLabelEn?: string;
  durationMs: number;
  onUndo: () => void | Promise<void>;
}

export function resolveUndoToastText(
  toast: Pick<
    UndoToastItem,
    'message' | 'messageTh' | 'messageEn' | 'actionLabel' | 'actionLabelTh' | 'actionLabelEn'
  >,
  lang: 'th' | 'en'
): { message: string; actionLabel: string } {
  const message =
    lang === 'en'
      ? toast.messageEn || toast.message
      : toast.messageTh || toast.message;
  const actionLabel =
    lang === 'en'
      ? toast.actionLabelEn || (toast.actionLabel === 'เลิกทำ' ? 'Undo' : toast.actionLabel) || 'Undo'
      : toast.actionLabelTh || (toast.actionLabel === 'Undo' ? 'เลิกทำ' : toast.actionLabel) || 'เลิกทำ';
  return { message, actionLabel };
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
