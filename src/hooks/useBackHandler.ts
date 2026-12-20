import { useEffect, useId, useRef } from 'react';
import { registerBackOverlay } from '../shared/historyBack';

/**
 * Registers an open modal, drawer, popover, or detail view with the global
 * mobile/tablet back-button (popstate) LIFO stack.
 *
 * Uses a ref for `onClose` so inline callbacks never re-order the stack.
 */
export function useBackHandler(active: boolean, onClose: () => void): void {
  const id = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    return registerBackOverlay(id, () => {
      onCloseRef.current();
    });
  }, [active, id]);
}
