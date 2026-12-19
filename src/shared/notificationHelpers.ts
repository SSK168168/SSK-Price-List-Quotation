import type { RealtimeNotification } from './types.ts';

export function computeUnreadCount(
  notifications: readonly RealtimeNotification[],
  username: string | null | undefined
): number {
  const key = String(username ?? '').trim().toLowerCase();
  if (!key) return 0;
  let count = 0;
  for (const n of notifications) {
    if (!n.readBy.some((r) => r.trim().toLowerCase() === key)) {
      count += 1;
    }
  }
  return count;
}

export function extractNewUnreadNotifications(
  incoming: readonly RealtimeNotification[],
  seenIds: Set<string>,
  username: string | null | undefined,
  initialized: boolean
): RealtimeNotification[] {
  const key = String(username ?? '').trim().toLowerCase();
  const newlyArrived: RealtimeNotification[] = [];

  for (const n of incoming) {
    const alreadySeen = seenIds.has(n.id);
    seenIds.add(n.id);
    if (!initialized || alreadySeen || !key) continue;
    const isRead = n.readBy.some((r) => r.trim().toLowerCase() === key);
    if (!isRead) {
      newlyArrived.push(n);
    }
  }

  return newlyArrived;
}

export function markNotificationsReadOptimistic(
  notifications: readonly RealtimeNotification[],
  username: string | null | undefined,
  notificationId?: string
): RealtimeNotification[] {
  const key = String(username ?? '').trim().toLowerCase();
  if (!key) return [...notifications];
  return notifications.map((n) => {
    if (notificationId && n.id !== notificationId) {
      return n;
    }
    if (n.readBy.some((r) => r.trim().toLowerCase() === key)) {
      return n;
    }
    return {
      ...n,
      readBy: [...n.readBy, key],
    };
  });
}

export function formatDocumentTitleWithBadge(
  baseTitle: string,
  unreadCount: number
): string {
  const cleanBase = String(baseTitle || '').replace(/^\(\d+\+?\)\s*/, '').trim();
  const count = Math.max(0, Math.floor(Number(unreadCount) || 0));
  if (count <= 0) return cleanBase;
  const label = count > 99 ? '99+' : String(count);
  return `(${label}) ${cleanBase}`;
}

export interface BadgeNavigatorLike {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

export async function syncAppBadgeSafe(
  unreadCount: number,
  nav: BadgeNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as BadgeNavigatorLike)
    : undefined
): Promise<void> {
  if (!nav) return;
  const count = Math.max(0, Math.floor(Number(unreadCount) || 0));
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(count);
    } else if (count === 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    } else if (count === 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(0);
    }
  } catch {
    // Ignore unsupported / non-installed context errors safely
  }
}

export type DevicePopupState =
  | 'granted'
  | 'default'
  | 'denied'
  | 'ios-install-required'
  | 'gas-iframe'
  | 'unsupported';

export function resolveDevicePopupState(params: {
  hasNotificationApi: boolean;
  permission?: 'default' | 'granted' | 'denied';
  isIOS: boolean;
  isStandalone: boolean;
  isGas: boolean;
}): DevicePopupState {
  if (params.isGas) return 'gas-iframe';
  if (!params.hasNotificationApi) {
    if (params.isIOS && !params.isStandalone) {
      return 'ios-install-required';
    }
    return 'unsupported';
  }
  if (params.permission === 'granted') return 'granted';
  if (params.permission === 'denied') return 'denied';
  return 'default';
}

export interface ActorNameSource {
  username?: string | null;
  name?: string | null;
}

export function resolveNotificationActorName(
  actor: string | null | undefined,
  users: readonly ActorNameSource[] = [],
  onlineUsers: readonly ActorNameSource[] = [],
  currentUser?: ActorNameSource | null
): string {
  const raw = String(actor ?? '').trim();
  if (!raw) return '';
  const needle = raw.toLowerCase();

  const pools: Array<readonly ActorNameSource[]> = [
    users,
    onlineUsers,
    currentUser ? [currentUser] : [],
  ];

  for (const pool of pools) {
    for (const candidate of pool) {
      const u = String(candidate?.username ?? '').trim().toLowerCase();
      const n = String(candidate?.name ?? '').trim();
      if (!n) continue;
      if ((u && u === needle) || n.toLowerCase() === needle) {
        return n;
      }
    }
  }

  return raw;
}

export function formatNotificationMessageWithActorName(
  message: string | null | undefined,
  rawActor: string | null | undefined,
  resolvedActorName: string | null | undefined
): string {
  const msg = String(message ?? '');
  const actor = String(rawActor ?? '').trim();
  const display = String(resolvedActorName ?? '').trim();
  if (!msg || !actor || !display || actor.toLowerCase() === display.toLowerCase()) {
    return msg;
  }

  const lowerMsg = msg.toLowerCase();
  const lowerActor = actor.toLowerCase();
  if (lowerMsg.startsWith(lowerActor)) {
    const after = msg.slice(actor.length);
    if (!after || /^[\s:：,\-]/.test(after)) {
      return `${display}${after}`;
    }
  }

  return msg;
}

