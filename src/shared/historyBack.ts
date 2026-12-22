import type { PageId } from './types';

export const VALID_PAGE_IDS: readonly PageId[] = [
  'home',
  'products',
  'quotation',
  'history',
  'customers',
  'backorders',
  'backorder-records',
  'users',
  'audit-log',
  'guide',
] as const;

const VALID_PAGE_SET = new Set<string>(VALID_PAGE_IDS);

export interface AppHistoryState {
  __sskApp: true;
  kind: 'guard' | 'page';
  page: PageId;
  depth: number;
}

export interface PopNavigationDecision {
  action: 'close-overlay' | 'stay-home' | 'navigate';
  nextPage: PageId;
  nextStack: PageId[];
  repushState: boolean;
  repushDepth: number;
}

export function isValidPageId(value: unknown): value is PageId {
  return typeof value === 'string' && VALID_PAGE_SET.has(value);
}

export function isAppHistoryState(state: unknown): state is AppHistoryState {
  if (!state || typeof state !== 'object') return false;
  const s = state as Record<string, unknown>;
  return (
    s.__sskApp === true &&
    (s.kind === 'guard' || s.kind === 'page') &&
    isValidPageId(s.page) &&
    typeof s.depth === 'number' &&
    Number.isFinite(s.depth)
  );
}

export function buildAppHistoryState(
  kind: 'guard' | 'page',
  page: PageId,
  depth: number
): AppHistoryState {
  return {
    __sskApp: true,
    kind,
    page,
    depth: Math.max(0, Math.floor(depth)),
  };
}

export function buildSafeHashUrl(page: PageId): string {
  return `#${page}`;
}

export function createPageStack(initialPage: PageId = 'home'): PageId[] {
  if (initialPage === 'home') return ['home'];
  return ['home', initialPage];
}

export function pushPageToStack(stack: readonly PageId[], nextPage: PageId): PageId[] {
  if (nextPage === 'home') {
    return ['home'];
  }
  const base: PageId[] =
    stack.length > 0 && stack[0] === 'home' ? [...stack] : ['home', ...stack];
  if (base[base.length - 1] === nextPage) {
    return base;
  }
  return [...base, nextPage];
}

export function resolveProductCategoryFilterOnNavigation(params: {
  nextPage: PageId;
  explicitCategoryFilter?: string;
}): string {
  if (params.nextPage !== 'products') {
    return '';
  }
  const explicit = typeof params.explicitCategoryFilter === 'string' ? params.explicitCategoryFilter.trim() : '';
  return explicit;
}

export function resolvePopNavigation(params: {
  currentPage: PageId;
  pageStack: readonly PageId[];
  statePage: PageId | null;
  stateKind: 'guard' | 'page' | null;
  hasOpenOverlay: boolean;
}): PopNavigationDecision {
  const normalizedStack =
    params.pageStack.length > 0 && params.pageStack[0] === 'home'
      ? [...params.pageStack]
      : createPageStack(params.currentPage);

  if (params.hasOpenOverlay) {
    const depth = params.currentPage === 'home' ? 1 : Math.max(1, normalizedStack.length);
    return {
      action: 'close-overlay',
      nextPage: params.currentPage,
      nextStack: normalizedStack,
      repushState: true,
      repushDepth: depth,
    };
  }

  // On Home, trap history so users never accidentally exit the web app / installed PWA.
  if (params.currentPage === 'home') {
    return {
      action: 'stay-home',
      nextPage: 'home',
      nextStack: ['home'],
      repushState: true,
      repushDepth: 1,
    };
  }

  // Popped past index 1 directly onto the root guard entry -> land safely on Home and re-push Home.
  if (params.stateKind === 'guard') {
    return {
      action: 'navigate',
      nextPage: 'home',
      nextStack: ['home'],
      repushState: true,
      repushDepth: 1,
    };
  }

  const poppedStack =
    normalizedStack.length > 1 ? normalizedStack.slice(0, -1) : (['home'] as PageId[]);
  const stackPrevPage = poppedStack[poppedStack.length - 1] ?? 'home';

  // Prefer the in-memory stack's previous page so every back step follows the exact trail visited.
  // Fall back to history state when stack only had Home or diverged cleanly.
  let targetPage: PageId = stackPrevPage;
  let nextStack: PageId[] = poppedStack;
  let repushState = params.statePage === null;

  if (params.statePage && params.statePage !== params.currentPage) {
    if (stackPrevPage === params.statePage) {
      targetPage = params.statePage;
      nextStack = poppedStack;
    } else if (params.statePage === 'home') {
      targetPage = 'home';
      nextStack = ['home'];
    } else if (poppedStack.length > 1) {
      // Keep strict step-by-step stack order even if browser history drifted.
      targetPage = stackPrevPage;
      nextStack = poppedStack;
      repushState = true;
    } else {
      targetPage = params.statePage;
      nextStack = createPageStack(params.statePage);
    }
  }

  if (targetPage === 'home') {
    nextStack = ['home'];
  }

  return {
    action: 'navigate',
    nextPage: targetPage,
    nextStack,
    repushState,
    repushDepth: targetPage === 'home' ? 1 : Math.max(2, nextStack.length),
  };
}

// ---------- Global LIFO overlay registry for modals, drawers, detail views & menus ----------

interface BackOverlayEntry {
  id: string;
  onClose: () => void;
}

const overlayStack: BackOverlayEntry[] = [];

export function registerBackOverlay(id: string, onClose: () => void): () => void {
  const existingIdx = overlayStack.findIndex((entry) => entry.id === id);
  if (existingIdx !== -1) {
    overlayStack.splice(existingIdx, 1);
  }
  overlayStack.push({ id, onClose });

  return () => {
    const idx = overlayStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      overlayStack.splice(idx, 1);
    }
  };
}

export function hasBackOverlays(): boolean {
  return overlayStack.length > 0;
}

export function popTopBackOverlay(): boolean {
  const top = overlayStack.pop();
  if (!top) return false;
  top.onClose();
  return true;
}

export function clearAllBackOverlays(): void {
  overlayStack.length = 0;
}

export function getBackOverlayCount(): number {
  return overlayStack.length;
}
