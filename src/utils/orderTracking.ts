import type { ReceiptLineItem } from './receiptGenerator';

export const PAST_ORDERS_STORAGE_KEY = 'nix_network_past_orders';
export const AUDIT_LOGS_STORAGE_KEY = 'nix_network_audit_logs_v1';
export const PAST_ORDERS_UPDATED_EVENT = 'nix-past-orders-updated';
export const AUDIT_CHANGE_EVENT = 'nix-audit-logs-updated';
export const ORDER_DECISION_EVENT = 'nix-order-decision-event';

export type OrderLifecycleStage =
  | 'Order Placed'
  | 'Seen'
  | 'Claimed'
  | 'In Production'
  | 'Delivered'
  | 'Rejected';

export type LegacyPastOrderStatus =
  | 'Order Logged'
  | 'In Production'
  | 'Delivered'
  | OrderLifecycleStage;

export interface OrderChannelDispatch {
  channel: 'Discord' | 'Telegram' | 'Gmail';
  targetLabel: string;
  statusLabel: string;
  dispatchedAt: string;
  delivered: boolean;
}

export interface OrderRejectionDetails {
  reason: string;
  reviewNote: string;
  nextSteps: string;
  rejectedAt: string;
}

export interface OrderTimelineMeta {
  placedAt: string;
  dispatchedAt: string;
  dispatches: OrderChannelDispatch[];
  seenAt?: string;
  claimedAt?: string;
  inTransitAt?: string;
  deliveredAt?: string;
  rejectedAt?: string;
  rejection?: OrderRejectionDetails;
  pendingClientPopup?: 'claimed' | 'rejected' | null;
}

export interface PastOrder {
  orderRef: string;
  orderId: string;
  date: string;
  status?: LegacyPastOrderStatus | string;
  lifecycle?: OrderLifecycleStage;
  tracking?: OrderTimelineMeta;
  clientName: string;
  discordHandle: string;
  contact?: string;
  clientUid?: string;
  timerHours?: number;
  ownerNote?: string;
  items: ReceiptLineItem[];
  itemCount?: number;
  estimatedTotal: string;
  yourBudget: string;
  notes?: string;
  discordOk?: boolean;
  emailOk?: boolean;
}

export interface OrderDecisionEventPayload {
  orderRef: string;
  orderId: string;
  clientName: string;
  decision: 'claimed' | 'rejected';
  rejection?: OrderRejectionDetails;
  estimatedTotal: string;
  itemCount: number;
  timestampIso: string;
}

export function normalizeOrderLifecycle(
  status?: string,
  lifecycle?: OrderLifecycleStage
): OrderLifecycleStage {
  const candidate = lifecycle || status || '';
  if (candidate === 'Rejected') return 'Rejected';
  if (candidate === 'Delivered' || candidate === 'Completed') return 'Delivered';
  if (candidate === 'Claimed') return 'Claimed';
  if (candidate === 'In Production' || candidate === 'In Progress') return 'In Production';
  if (candidate === 'Seen') return 'Seen';
  return 'Order Placed';
}

export function createInitialTrackingMeta(
  timestampIso: string,
  options?: {
    discordOk?: boolean;
    telegramOk?: boolean;
    emailOk?: boolean;
    emailTarget?: string;
  }
): OrderTimelineMeta {
  const emailTarget = options?.emailTarget?.trim() || 'nikxnetwork@gmail.com';
  return {
    placedAt: timestampIso,
    dispatchedAt: timestampIso,
    dispatches: [
      {
        channel: 'Discord',
        targetLabel: 'Discord Desk & Receipts',
        statusLabel: options?.discordOk === false ? 'Queued / Retrying' : 'Message Dropped ✓',
        dispatchedAt: timestampIso,
        delivered: options?.discordOk !== false,
      },
      {
        channel: 'Telegram',
        targetLabel: 'Telegram Bot Relay',
        statusLabel: options?.telegramOk === false ? 'Queued / Retrying' : 'Message Dropped ✓',
        dispatchedAt: timestampIso,
        delivered: options?.telegramOk !== false,
      },
      {
        channel: 'Gmail',
        targetLabel: `Gmail (${emailTarget})`,
        statusLabel: options?.emailOk === false ? 'Queued / Retrying' : 'Reached Inbox ✓',
        dispatchedAt: timestampIso,
        delivered: options?.emailOk !== false,
      },
    ],
    pendingClientPopup: null,
  };
}

export function hydratePastOrderTracking(order: PastOrder): PastOrder & {
  lifecycle: OrderLifecycleStage;
  tracking: OrderTimelineMeta;
} {
  const lifecycle = normalizeOrderLifecycle(order.status, order.lifecycle);
  const baseTracking =
    order.tracking ??
    createInitialTrackingMeta(order.date, {
      discordOk: order.discordOk ?? true,
      telegramOk: true,
      emailOk: order.emailOk ?? true,
    });

  const tracking: OrderTimelineMeta = {
    ...baseTracking,
    placedAt: baseTracking.placedAt || order.date,
    dispatchedAt: baseTracking.dispatchedAt || order.date,
    dispatches:
      Array.isArray(baseTracking.dispatches) && baseTracking.dispatches.length > 0
        ? baseTracking.dispatches
        : createInitialTrackingMeta(order.date).dispatches,
  };

  if ((lifecycle === 'Claimed' || lifecycle === 'In Production') && !tracking.claimedAt) {
    tracking.seenAt = tracking.seenAt || order.date;
    tracking.claimedAt = tracking.claimedAt || order.date;
    tracking.inTransitAt = tracking.inTransitAt || tracking.claimedAt;
  }
  if (lifecycle === 'Delivered' && !tracking.deliveredAt) {
    tracking.seenAt = tracking.seenAt || order.date;
    tracking.claimedAt = tracking.claimedAt || order.date;
    tracking.inTransitAt = tracking.inTransitAt || order.date;
    tracking.deliveredAt = tracking.deliveredAt || order.date;
  }
  if (lifecycle === 'Seen' && !tracking.seenAt) {
    tracking.seenAt = order.date;
  }

  return {
    ...order,
    lifecycle,
    tracking,
  };
}

export function formatTrackerTimestamp(iso?: string): string {
  if (!iso) return 'Pending';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const dateStr = d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    });
    const timeStr = d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${dateStr} • ${timeStr.toUpperCase()}`;
  } catch {
    return iso;
  }
}

export function getLifecycleDisplayMeta(lifecycle: OrderLifecycleStage): {
  label: string;
  pillClasses: string;
} {
  switch (lifecycle) {
    case 'Rejected':
      return {
        label: 'Rejected by Nix Network',
        pillClasses: 'border-red-500/45 bg-red-500/15 text-red-300',
      };
    case 'Delivered':
      return {
        label: 'Delivered / Reached',
        pillClasses: 'border-[#00E676]/50 bg-[#00E676]/15 text-[#00E676]',
      };
    case 'Claimed':
    case 'In Production':
      return {
        label: 'Claimed • In Production',
        pillClasses: 'border-[#00E676]/40 bg-[#00E676]/12 text-[#00E676]',
      };
    case 'Seen':
      return {
        label: 'Seen ✓ • Under Review',
        pillClasses: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300',
      };
    case 'Order Placed':
    default:
      return {
        label: 'Under Review / In Process',
        pillClasses: 'border-amber-400/40 bg-amber-500/12 text-amber-300',
      };
  }
}

export type OrderWorkflowAction =
  | 'mark_seen'
  | 'claim'
  | 'approve_start'
  | 'deliver'
  | 'reject'
  | 'reset_review';

export const QUICK_REJECTION_PRESETS: {
  id: string;
  chipLabel: string;
  reason: string;
  how: string;
}[] = [
  {
    id: 'incomplete',
    chipLabel: 'Incomplete Brief',
    reason: 'Project brief is missing required assets, links, or clear deliverables.',
    how: 'Message @nixhil___ on Discord with your reference links & full scope to resubmit.',
  },
  {
    id: 'invalid-discord',
    chipLabel: 'Invalid Discord Handle',
    reason: 'The Discord username provided could not be found or reached.',
    how: 'Join our official Nix Network Discord server and DM @nixhil___ to verify your handle.',
  },
  {
    id: 'out-of-scope',
    chipLabel: 'Out of Scope',
    reason: 'Requested deliverables fall outside current Nix Network studio capabilities.',
    how: 'Chat with us directly on Discord to explore a supported package or custom alternative.',
  },
  {
    id: 'duplicate',
    chipLabel: 'Duplicate Order',
    reason: 'A duplicate application for this same request is already active in our queue.',
    how: 'Check your existing order card inside Your Orders or reach out on Discord for updates.',
  },
  {
    id: 'budget',
    chipLabel: 'Payment / Budget Mismatch',
    reason: 'Submitted client budget does not match the selected package production scope.',
    how: 'Message @nixhil___ on Discord to agree on an adjusted scope or custom studio quote.',
  },
  {
    id: 'custom',
    chipLabel: 'Custom Reason',
    reason: '',
    how: '',
  },
];

export function applyLifecycleMutation(
  prevLifecycle: OrderLifecycleStage,
  prevTracking: OrderTimelineMeta,
  action: OrderWorkflowAction,
  options?: {
    reason?: string;
    reviewNote?: string;
    nextSteps?: string;
  }
): {
  lifecycle: OrderLifecycleStage;
  legacyStatus: string;
  tracking: OrderTimelineMeta;
  decisionPopup: 'claimed' | 'rejected' | null;
} {
  const nowIso = new Date().toISOString();

  if (action === 'mark_seen') {
    const nextLifecycle: OrderLifecycleStage =
      prevLifecycle === 'Order Placed' ? 'Seen' : prevLifecycle;
    return {
      lifecycle: nextLifecycle,
      legacyStatus: nextLifecycle === 'Seen' ? 'Order Logged' : nextLifecycle,
      tracking: {
        ...prevTracking,
        seenAt: prevTracking.seenAt || nowIso,
      },
      decisionPopup: null,
    };
  }

  if (action === 'claim') {
    const claimedAt = prevTracking.claimedAt || nowIso;
    return {
      lifecycle: 'Claimed',
      legacyStatus: 'In Production',
      tracking: {
        ...prevTracking,
        seenAt: prevTracking.seenAt || nowIso,
        claimedAt,
        inTransitAt: prevTracking.inTransitAt || nowIso,
        rejectedAt: undefined,
        rejection: undefined,
        pendingClientPopup: 'claimed',
      },
      decisionPopup: 'claimed',
    };
  }

  if (action === 'approve_start') {
    const claimedAt = prevTracking.claimedAt || nowIso;
    return {
      lifecycle: 'In Production',
      legacyStatus: 'In Production',
      tracking: {
        ...prevTracking,
        seenAt: prevTracking.seenAt || nowIso,
        claimedAt,
        inTransitAt: nowIso,
        rejectedAt: undefined,
        rejection: undefined,
        pendingClientPopup: prevLifecycle === 'Claimed' ? null : 'claimed',
      },
      decisionPopup: prevLifecycle === 'Claimed' ? null : 'claimed',
    };
  }

  if (action === 'deliver') {
    return {
      lifecycle: 'Delivered',
      legacyStatus: 'Delivered',
      tracking: {
        ...prevTracking,
        seenAt: prevTracking.seenAt || nowIso,
        claimedAt: prevTracking.claimedAt || nowIso,
        inTransitAt: prevTracking.inTransitAt || nowIso,
        deliveredAt: nowIso,
        rejectedAt: undefined,
        rejection: undefined,
        pendingClientPopup: null,
      },
      decisionPopup: null,
    };
  }

  if (action === 'reject') {
    const rejection: OrderRejectionDetails = {
      reason:
        options?.reason?.trim() ||
        'Incomplete project brief or unsupported custom scope.',
      reviewNote:
        options?.reviewNote?.trim() ||
        'Reviewed by Nix Network Production Desk.',
      nextSteps:
        options?.nextSteps?.trim() ||
        'Join our Discord desk with full references & clear deliverables to re-apply.',
      rejectedAt: nowIso,
    };
    return {
      lifecycle: 'Rejected',
      legacyStatus: 'Rejected',
      tracking: {
        ...prevTracking,
        seenAt: prevTracking.seenAt || nowIso,
        rejectedAt: nowIso,
        rejection,
        claimedAt: undefined,
        inTransitAt: undefined,
        deliveredAt: undefined,
        pendingClientPopup: 'rejected',
      },
      decisionPopup: 'rejected',
    };
  }

  // reset_review
  return {
    lifecycle: prevTracking.seenAt ? 'Seen' : 'Order Placed',
    legacyStatus: 'Order Logged',
    tracking: {
      placedAt: prevTracking.placedAt,
      dispatchedAt: prevTracking.dispatchedAt,
      dispatches: prevTracking.dispatches,
      seenAt: prevTracking.seenAt,
      pendingClientPopup: null,
    },
    decisionPopup: null,
  };
}

export function emitOrderDecisionPopup(payload: OrderDecisionEventPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OrderDecisionEventPayload>(ORDER_DECISION_EVENT, {
      detail: payload,
    })
  );
}

export function clearPendingClientPopup(orderRef: string, orderId: string): void {
  try {
    const raw = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    let changed = false;
    const next = parsed.map((o: PastOrder) => {
      if (o && o.orderRef === orderRef && o.orderId === orderId && o.tracking?.pendingClientPopup) {
        changed = true;
        return {
          ...o,
          tracking: {
            ...o.tracking,
            pendingClientPopup: null,
          },
        };
      }
      return o;
    });
    if (changed) {
      localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(next));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
      }
    }
  } catch {
    // Ignore storage update errors
  }
}

export function updateOrderChannelDispatches(
  orderRef: string,
  orderId: string,
  results: {
    discordOk: boolean;
    telegramOk: boolean;
    emailOk: boolean;
    dispatchedAt: string;
    emailTarget?: string;
  }
): void {
  const emailTarget = results.emailTarget?.trim() || 'nikxnetwork@gmail.com';
  const nextDispatches: OrderChannelDispatch[] = [
    {
      channel: 'Discord',
      targetLabel: 'Discord Desk & Receipts',
      statusLabel: results.discordOk ? 'Message Dropped ✓' : 'Logged Locally (Retry Desk)',
      dispatchedAt: results.dispatchedAt,
      delivered: results.discordOk,
    },
    {
      channel: 'Telegram',
      targetLabel: 'Telegram Bot Relay',
      statusLabel: results.telegramOk ? 'Message Dropped ✓' : 'Logged Locally (Retry Desk)',
      dispatchedAt: results.dispatchedAt,
      delivered: results.telegramOk,
    },
    {
      channel: 'Gmail',
      targetLabel: `Gmail (${emailTarget})`,
      statusLabel: results.emailOk ? 'Reached Inbox ✓' : 'Logged Locally (Retry Desk)',
      dispatchedAt: results.dispatchedAt,
      delivered: results.emailOk,
    },
  ];

  try {
    const rawOrders = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (rawOrders) {
      const parsed = JSON.parse(rawOrders);
      if (Array.isArray(parsed)) {
        let changed = false;
        const updated = parsed.map((o: PastOrder) => {
          if (o && o.orderRef === orderRef && o.orderId === orderId) {
            changed = true;
            const hydrated = hydratePastOrderTracking(o);
            return {
              ...hydrated,
              discordOk: results.discordOk,
              emailOk: results.emailOk,
              tracking: {
                ...hydrated.tracking,
                dispatchedAt: results.dispatchedAt,
                dispatches: nextDispatches,
              },
            };
          }
          return o;
        });
        if (changed) {
          localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(updated));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
          }
        }
      }
    }
  } catch {
    // Ignore storage errors
  }

  try {
    const rawLogs = localStorage.getItem(AUDIT_LOGS_STORAGE_KEY);
    if (rawLogs) {
      const parsedLogs = JSON.parse(rawLogs);
      if (Array.isArray(parsedLogs)) {
        let changed = false;
        const updatedLogs = parsedLogs.map((entry: Record<string, unknown>) => {
          const orderObj = entry?.order as Record<string, unknown> | undefined;
          if (orderObj && orderObj.orderRef === orderRef && orderObj.orderId === orderId) {
            changed = true;
            const existingTracking = (entry.tracking as OrderTimelineMeta | undefined) ??
              createInitialTrackingMeta(results.dispatchedAt);
            return {
              ...entry,
              tracking: {
                ...existingTracking,
                dispatchedAt: results.dispatchedAt,
                dispatches: nextDispatches,
              },
            };
          }
          return entry;
        });
        if (changed) {
          localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(updatedLogs));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(AUDIT_CHANGE_EVENT));
          }
        }
      }
    }
  } catch {
    // Ignore audit log dispatch sync errors
  }
}
