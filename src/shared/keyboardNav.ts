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

/**
 * Returns true when a keydown event should trigger the PC quick-search shortcut ("F" / "f"):
 * ignores modifiers (Ctrl/Cmd/Alt), IME composition, and typing inside form fields.
 */
export function shouldHandleGlobalSearchShortcut(e: {
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean; keyCode?: number };
  target?: EventTarget | null;
}): boolean {
  if (isImeComposingEvent(e)) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key !== 'f' && e.key !== 'F') return false;
  if (isInteractiveTextElement(e.target ?? null)) return false;
  return true;
}

/**
 * Focuses and selects the topmost visible search input on the page
 * (prioritizing inputs inside an open modal dialog if present).
 */
export function focusActiveSearchInput(root: Document = document): boolean {
  const selector = 'input[data-search-input="true"]:not([disabled])';
  const isVisible = (el: HTMLInputElement) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  };

  const dialogs = Array.from(root.querySelectorAll<HTMLElement>('[role="dialog"]'));
  for (let i = dialogs.length - 1; i >= 0; i -= 1) {
    const modalCandidates = Array.from(dialogs[i].querySelectorAll<HTMLInputElement>(selector));
    const target = modalCandidates.find(isVisible);
    if (target) {
      target.focus();
      target.select();
      return true;
    }
  }

  const pageCandidates = Array.from(root.querySelectorAll<HTMLInputElement>(selector));
  const target = pageCandidates.find(isVisible);
  if (!target) return false;
  target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  target.focus();
  target.select();
  return true;
}

