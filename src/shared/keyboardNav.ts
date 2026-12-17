export function clampIndex(index: number, length: number): number {
  if (length <= 0) return -1;
  if (index < 0) return 0;
  if (index >= length) return length - 1;
  return index;
}

export function moveListIndex(
  currentIndex: number,
  delta: 1 | -1,
  length: number
): number {
  if (length <= 0) return -1;
  if (currentIndex < 0) {
    return delta > 0 ? 0 : length - 1;
  }
  return clampIndex(currentIndex + delta, length);
}

export function isImeComposingEvent(e: {
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean; keyCode?: number };
}): boolean {
  return Boolean(
    e.isComposing ||
      e.keyCode === 229 ||
      e.nativeEvent?.isComposing ||
      e.nativeEvent?.keyCode === 229
  );
}

export function shouldAllowHorizontalCellJump(
  el: EventTarget | null,
  direction: 'left' | 'right'
): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return false;
  if (el instanceof HTMLSelectElement) return false;
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'button') {
      return true;
    }
    const len = el.value.length;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === null || end === null) {
      return len === 0;
    }
    // Fully highlighted cell value (e.g. from focus-select) jumps smoothly like a spreadsheet cell
    if (start === 0 && end === len) {
      return true;
    }
    if (direction === 'left') {
      return start === 0 && end === 0;
    }
    return start === len && end === len;
  }
  return true;
}

export function isInteractiveTextElement(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el instanceof HTMLInputElement) {
    return el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'button' && el.type !== 'submit';
  }
  return false;
}
