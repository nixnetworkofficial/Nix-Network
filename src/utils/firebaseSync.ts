import {
  DEFAULT_FIREBASE_DB_URL,
  getActiveFirebaseDbUrl,
  getActiveSystemLogsWebhookUrl,
  sanitizeFirebaseDbUrl,
} from './studioCms';
import {
  PAST_ORDERS_STORAGE_KEY,
  PAST_ORDERS_UPDATED_EVENT,
  applyLifecycleMutation,
  createInitialTrackingMeta,
  emitOrderDecisionPopup,
  hydratePastOrderTracking,
  normalizeOrderLifecycle,
  type OrderChannelDispatch,
  type OrderLifecycleStage,
  type OrderRejectionDetails,
  type OrderTimelineMeta,
  type OrderWorkflowAction,
  type PastOrder,
} from './orderTracking';
import type { ReceiptLineItem } from './receiptGenerator';
import {
  type ManagerAllowedAction,
  type SecuritySettingsRecord,
  coerceSecuritySettings,
  createDefaultSecuritySettings,
  isManagerActionAllowed,
  readCachedSecuritySettings,
  sanitizeTextInput,
  writeCachedSecuritySettings,
} from './securityAuth';

export type FirebaseOrderStatus = 'reviewing' | 'claimed' | 'approved' | 'rejected';
export type FirebaseDeliveryStatus =
  | 'processing'
  | 'in_production'
  | 'delivered'
  | 'halted';

export interface FirebaseOrderChannels {
  discord: 'Dropped' | 'Pending' | 'Failed';
  telegram: 'Dropped' | 'Pending' | 'Failed';
  gmail: 'Reached' | 'Pending' | 'Failed';
}

export interface FirebaseOrderRecord {
  orderRef: string;
  orderId: string;
  clientName: string;
  discordHandle: string;
  contact: string;
  clientUid?: string;
  items: ReceiptLineItem[];
  total: string;
  yourBudget: string;
  notes: string;
  ownerNote?: string;
  createdAt: string;
  timerHours: number;
  channels: FirebaseOrderChannels;
  seenAt: string | null;
  status: FirebaseOrderStatus;
  deliveryStatus: FirebaseDeliveryStatus;
  rejectionReason: string;
  rejectionHow: string;
  rejectionNextSteps: string;
  claimedAt: string | null;
  rejectedAt: string | null;
  deliveredAt: string | null;
  updatedAt: string;
  updatedBy?: string;
}

export const CLIENT_UID_STORAGE_KEY = 'nix_client_uid';
const BLOCKED_USERS_CACHE_KEY = 'nix_network_blocked_users_cache_v1';

const REQUEST_TIMEOUT_MS = 5000;
const POLL_FALLBACK_MS = 3000;

/**
 * Persistent device fingerprint stored in localStorage (`nix_client_uid`)
 * so every placed order carries a stable device identifier for anti-spam blocking.
 */
export function getOrCreateClientUid(): string {
  try {
    const existing = localStorage.getItem(CLIENT_UID_STORAGE_KEY)?.trim();
    if (existing) return existing;
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
        : Math.random().toString(36).slice(2, 12);
    const created = `nxu-${Date.now().toString(36)}-${rand}`.toLowerCase();
    localStorage.setItem(CLIENT_UID_STORAGE_KEY, created);
    return created;
  } catch {
    return `nxu-${Date.now().toString(36)}`;
  }
}

/**
 * Local guard preventing the 4.5s OrderDecisionModal pop-out from firing multiple
 * times on page reloads once already shown for that order & status.
 */
export function getOrderAlertSeenKey(
  orderRef: string,
  status: 'claimed' | 'rejected'
): string {
  return `nix_seen_alerts_${orderRef}_${status}`;
}

export function hasSeenOrderAlert(
  orderRef: string,
  status: 'claimed' | 'rejected'
): boolean {
  try {
    return localStorage.getItem(getOrderAlertSeenKey(orderRef, status)) === '1';
  } catch {
    return false;
  }
}

export function markOrderAlertSeen(
  orderRef: string,
  status: 'claimed' | 'rejected'
): void {
  try {
    localStorage.setItem(getOrderAlertSeenKey(orderRef, status), '1');
  } catch {
    // Ignore storage errors
  }
}

export function clearOrderAlertSeen(orderRef: string): void {
  try {
    localStorage.removeItem(getOrderAlertSeenKey(orderRef, 'claimed'));
    localStorage.removeItem(getOrderAlertSeenKey(orderRef, 'rejected'));
  } catch {
    // Ignore storage errors
  }
}

function encodeOrderPathKey(orderRef: string): string {
  return encodeURIComponent(orderRef.trim().replace(/[.#$[\]/]/g, '_'));
}

function buildOrderUrl(orderRef: string, dbUrl?: string): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/orders/${encodeOrderPathKey(orderRef)}.json`;
}

function buildOrdersRootUrl(dbUrl?: string, query = ''): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/orders.json${query}`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    if (res.status === 204) return null;
    return (await res.json()) as T | null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function pastOrderToFirebaseRecord(
  order: PastOrder,
  timerHours = 24
): FirebaseOrderRecord {
  const hydrated = hydratePastOrderTracking(order);
  const lc = hydrated.lifecycle;

  let status: FirebaseOrderStatus = 'reviewing';
  let deliveryStatus: FirebaseDeliveryStatus = 'processing';
  if (lc === 'Rejected') {
    status = 'rejected';
    deliveryStatus = 'halted';
  } else if (lc === 'Delivered') {
    status = 'claimed';
    deliveryStatus = 'delivered';
  } else if (lc === 'In Production') {
    status = 'approved';
    deliveryStatus = 'in_production';
  } else if (lc === 'Claimed') {
    status = 'claimed';
    deliveryStatus = 'processing';
  }

  const findChannelDelivered = (ch: OrderChannelDispatch['channel'], fallback = true) => {
    const found = hydrated.tracking.dispatches.find((d) => d.channel === ch);
    return found ? found.delivered : fallback;
  };

  const resolvedTimerHours =
    typeof hydrated.timerHours === 'number' && Number.isFinite(hydrated.timerHours) && hydrated.timerHours > 0
      ? Math.round(hydrated.timerHours)
      : Number.isFinite(timerHours) && timerHours > 0
      ? Math.round(timerHours)
      : 24;

  return {
    orderRef: hydrated.orderRef,
    orderId: hydrated.orderId,
    clientName: hydrated.clientName,
    discordHandle: hydrated.discordHandle,
    contact: hydrated.contact || hydrated.discordHandle,
    clientUid: hydrated.clientUid || getOrCreateClientUid(),
    items: Array.isArray(hydrated.items) ? hydrated.items : [],
    total: hydrated.estimatedTotal,
    yourBudget: hydrated.yourBudget || 'Matches Estimate',
    notes: hydrated.notes || '',
    ownerNote: hydrated.ownerNote || '',
    createdAt: hydrated.date,
    timerHours: resolvedTimerHours,
    channels: {
      discord: findChannelDelivered('Discord', hydrated.discordOk ?? true) ? 'Dropped' : 'Failed',
      telegram: findChannelDelivered('Telegram', true) ? 'Dropped' : 'Failed',
      gmail: findChannelDelivered('Gmail', hydrated.emailOk ?? true) ? 'Reached' : 'Failed',
    },
    seenAt: hydrated.tracking.seenAt ?? null,
    status,
    deliveryStatus,
    rejectionReason: hydrated.tracking.rejection?.reason ?? '',
    rejectionHow: hydrated.tracking.rejection?.reviewNote ?? '',
    rejectionNextSteps: hydrated.tracking.rejection?.nextSteps ?? '',
    claimedAt: hydrated.tracking.claimedAt ?? null,
    rejectedAt: hydrated.tracking.rejectedAt ?? null,
    deliveredAt: hydrated.tracking.deliveredAt ?? null,
    updatedAt: new Date().toISOString(),
  };
}

function coerceFirebaseOrderRecord(raw: unknown): FirebaseOrderRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const orderRef = typeof r.orderRef === 'string' ? r.orderRef.trim() : '';
  if (!orderRef) return null;

  const createdAt =
    typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : new Date().toISOString();
  const updatedAt =
    typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : createdAt;

  const statusRaw = r.status;
  const status: FirebaseOrderStatus =
    statusRaw === 'claimed' || statusRaw === 'approved' || statusRaw === 'rejected'
      ? statusRaw
      : 'reviewing';

  const deliveryRaw = r.deliveryStatus;
  const deliveryStatus: FirebaseDeliveryStatus =
    deliveryRaw === 'delivered' ||
    deliveryRaw === 'halted' ||
    deliveryRaw === 'in_production'
      ? deliveryRaw
      : status === 'rejected'
      ? 'halted'
      : status === 'approved'
      ? 'in_production'
      : 'processing';

  const chRaw = (r.channels && typeof r.channels === 'object' ? r.channels : {}) as Record<
    string,
    unknown
  >;

  const normalizedItems: ReceiptLineItem[] = Array.isArray(r.items)
    ? (r.items as unknown[]).map((entry) => {
        const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        return {
          itemId: typeof it.itemId === 'string' ? it.itemId : undefined,
          title: typeof it.title === 'string' ? it.title : 'Service Item',
          category: typeof it.category === 'string' ? it.category : 'Studio',
          quantity: typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : 1,
          amountLabel: typeof it.amountLabel === 'string' ? it.amountLabel : '₹0',
          ...(typeof it.lineNote === 'string' && it.lineNote.trim()
            ? { lineNote: it.lineNote }
            : {}),
        };
      })
    : [];

  return {
    orderRef,
    orderId: typeof r.orderId === 'string' && r.orderId ? r.orderId : `#ORD-${orderRef}`,
    clientName: typeof r.clientName === 'string' && r.clientName ? r.clientName : 'Client',
    discordHandle:
      typeof r.discordHandle === 'string' && r.discordHandle ? r.discordHandle : '@client',
    contact: typeof r.contact === 'string' ? r.contact : '',
    clientUid: typeof r.clientUid === 'string' && r.clientUid ? r.clientUid : undefined,
    items: normalizedItems,
    total: typeof r.total === 'string' && r.total ? r.total : '₹0',
    yourBudget:
      typeof r.yourBudget === 'string' && r.yourBudget ? r.yourBudget : 'Matches Estimate',
    notes: typeof r.notes === 'string' ? r.notes : '',
    ownerNote: typeof r.ownerNote === 'string' ? r.ownerNote : '',
    createdAt,
    timerHours: typeof r.timerHours === 'number' && r.timerHours > 0 ? r.timerHours : 24,
    channels: {
      discord:
        chRaw.discord === 'Failed' || chRaw.discord === 'Pending' ? chRaw.discord : 'Dropped',
      telegram:
        chRaw.telegram === 'Failed' || chRaw.telegram === 'Pending' ? chRaw.telegram : 'Dropped',
      gmail: chRaw.gmail === 'Failed' || chRaw.gmail === 'Pending' ? chRaw.gmail : 'Reached',
    },
    seenAt: typeof r.seenAt === 'string' && r.seenAt ? r.seenAt : null,
    status,
    deliveryStatus,
    rejectionReason: typeof r.rejectionReason === 'string' ? r.rejectionReason : '',
    rejectionHow: typeof r.rejectionHow === 'string' ? r.rejectionHow : '',
    rejectionNextSteps: typeof r.rejectionNextSteps === 'string' ? r.rejectionNextSteps : '',
    claimedAt: typeof r.claimedAt === 'string' && r.claimedAt ? r.claimedAt : null,
    rejectedAt: typeof r.rejectedAt === 'string' && r.rejectedAt ? r.rejectedAt : null,
    deliveredAt: typeof r.deliveredAt === 'string' && r.deliveredAt ? r.deliveredAt : null,
    updatedAt,
    updatedBy: typeof r.updatedBy === 'string' && r.updatedBy.trim() ? r.updatedBy.trim() : undefined,
  };
}

export function firebaseRecordToPastOrder(
  record: FirebaseOrderRecord,
  existing?: PastOrder
): PastOrder {
  const createdIso = record.createdAt || existing?.date || new Date().toISOString();

  let lifecycle: OrderLifecycleStage = 'Order Placed';
  let legacyStatus = 'Order Logged';

  if (record.status === 'rejected' || record.deliveryStatus === 'halted') {
    lifecycle = 'Rejected';
    legacyStatus = 'Rejected';
  } else if (record.deliveryStatus === 'delivered' || record.deliveredAt) {
    lifecycle = 'Delivered';
    legacyStatus = 'Delivered';
  } else if (record.status === 'approved' || record.deliveryStatus === 'in_production') {
    lifecycle = 'In Production';
    legacyStatus = 'In Production';
  } else if (record.status === 'claimed' || record.claimedAt) {
    lifecycle = 'Claimed';
    legacyStatus = 'In Production';
  } else if (record.seenAt) {
    lifecycle = 'Seen';
    legacyStatus = 'Order Logged';
  }

  const baseTracking =
    existing?.tracking ??
    createInitialTrackingMeta(createdIso, {
      discordOk: record.channels.discord !== 'Failed',
      telegramOk: record.channels.telegram !== 'Failed',
      emailOk: record.channels.gmail !== 'Failed',
    });

  const dispatches: OrderChannelDispatch[] = [
    {
      channel: 'Discord',
      targetLabel: 'Discord Desk & Receipts',
      statusLabel:
        record.channels.discord === 'Failed'
          ? 'Logged Locally (Retry Desk)'
          : record.channels.discord === 'Pending'
          ? 'Dispatching…'
          : 'Message Dropped ✓',
      dispatchedAt: baseTracking.dispatchedAt || createdIso,
      delivered: record.channels.discord !== 'Failed',
    },
    {
      channel: 'Telegram',
      targetLabel: 'Telegram Bot Relay',
      statusLabel:
        record.channels.telegram === 'Failed'
          ? 'Logged Locally (Retry Desk)'
          : record.channels.telegram === 'Pending'
          ? 'Dispatching…'
          : 'Message Dropped ✓',
      dispatchedAt: baseTracking.dispatchedAt || createdIso,
      delivered: record.channels.telegram !== 'Failed',
    },
    {
      channel: 'Gmail',
      targetLabel:
        baseTracking.dispatches.find((d) => d.channel === 'Gmail')?.targetLabel ||
        'Gmail Desk',
      statusLabel:
        record.channels.gmail === 'Failed'
          ? 'Logged Locally (Retry Desk)'
          : record.channels.gmail === 'Pending'
          ? 'Sending…'
          : 'Reached Inbox ✓',
      dispatchedAt: baseTracking.dispatchedAt || createdIso,
      delivered: record.channels.gmail !== 'Failed',
    },
  ];

  const rejection: OrderRejectionDetails | undefined =
    lifecycle === 'Rejected'
      ? {
          reason:
            record.rejectionReason.trim() ||
            'Incomplete project brief or unsupported custom scope.',
          reviewNote:
            record.rejectionHow.trim() || 'Reviewed by Nix Network Production Desk.',
          nextSteps:
            record.rejectionNextSteps.trim() ||
            'Join our Discord desk with full references & clear deliverables to re-apply.',
          rejectedAt: record.rejectedAt || record.updatedAt || createdIso,
        }
      : undefined;

  const tracking: OrderTimelineMeta = {
    placedAt: baseTracking.placedAt || createdIso,
    dispatchedAt: baseTracking.dispatchedAt || createdIso,
    dispatches,
    seenAt: record.seenAt ?? undefined,
    claimedAt: record.claimedAt ?? undefined,
    inTransitAt:
      lifecycle === 'Claimed' || lifecycle === 'Delivered'
        ? record.claimedAt ?? record.updatedAt ?? createdIso
        : undefined,
    deliveredAt: record.deliveredAt ?? undefined,
    rejectedAt: record.rejectedAt ?? undefined,
    rejection,
    pendingClientPopup: null,
  };

  return {
    ...(existing ?? {}),
    orderRef: record.orderRef,
    orderId: record.orderId,
    date: createdIso,
    status: legacyStatus,
    lifecycle: normalizeOrderLifecycle(legacyStatus, lifecycle),
    tracking,
    clientName: record.clientName,
    discordHandle: record.discordHandle,
    contact: record.contact || existing?.contact,
    clientUid: record.clientUid || existing?.clientUid,
    timerHours: record.timerHours > 0 ? record.timerHours : existing?.timerHours,
    ownerNote: record.ownerNote ?? existing?.ownerNote ?? '',
    items: record.items.length > 0 ? record.items : existing?.items ?? [],
    itemCount:
      existing?.itemCount ??
      record.items.reduce((sum, it) => sum + Math.max(1, it.quantity || 1), 0),
    estimatedTotal: record.total,
    yourBudget: record.yourBudget,
    notes: record.notes,
    discordOk: record.channels.discord !== 'Failed',
    emailOk: record.channels.gmail !== 'Failed',
  };
}

export async function pushOrderToFirebase(
  order: PastOrder,
  timerHours = 24
): Promise<boolean> {
  const payload = pastOrderToFirebaseRecord(order, timerHours);
  const res = await fetchJsonWithTimeout<FirebaseOrderRecord>(
    buildOrderUrl(order.orderRef),
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return res !== null;
}

export async function patchOrderInFirebase(
  orderRef: string,
  patch: Partial<FirebaseOrderRecord>
): Promise<boolean> {
  if (!orderRef.trim()) return false;
  const payload: Partial<FirebaseOrderRecord> = {
    ...patch,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  const res = await fetchJsonWithTimeout<Partial<FirebaseOrderRecord>>(
    buildOrderUrl(orderRef),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return res !== null;
}

export async function fetchOrderFromFirebase(
  orderRef: string
): Promise<FirebaseOrderRecord | null> {
  if (!orderRef.trim()) return null;
  const raw = await fetchJsonWithTimeout<unknown>(buildOrderUrl(orderRef), {
    method: 'GET',
  });
  return coerceFirebaseOrderRecord(raw);
}

export async function fetchAllOrdersFromFirebase(
  dbUrl?: string
): Promise<FirebaseOrderRecord[]> {
  const raw = await fetchJsonWithTimeout<Record<string, unknown> | null>(
    buildOrdersRootUrl(dbUrl),
    { method: 'GET' }
  );
  if (!raw || typeof raw !== 'object') return [];
  const records: FirebaseOrderRecord[] = [];
  for (const value of Object.values(raw)) {
    const rec = coerceFirebaseOrderRecord(value);
    if (rec) records.push(rec);
  }
  return records.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function deleteOrderInFirebase(orderRef: string): Promise<boolean> {
  if (!orderRef.trim()) return false;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(buildOrderUrl(orderRef), {
      method: 'DELETE',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearAllOrdersInFirebase(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(buildOrdersRootUrl(), {
      method: 'DELETE',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function testFirebaseConnection(dbUrl?: string): Promise<{
  ok: boolean;
  latencyMs: number;
  orderCount: number;
  message: string;
}> {
  const start = performance.now();
  const targetUrl = sanitizeFirebaseDbUrl(dbUrl ?? DEFAULT_FIREBASE_DB_URL);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(buildOrdersRootUrl(targetUrl, '?shallow=true'), {
      method: 'GET',
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        orderCount: 0,
        message: `HTTP ${res.status} — Check Firebase Realtime Database URL or rules.`,
      };
    }
    const data = (await res.json()) as Record<string, unknown> | null;
    const count = data && typeof data === 'object' ? Object.keys(data).length : 0;
    return {
      ok: true,
      latencyMs,
      orderCount: count,
      message: `Connected (${latencyMs}ms) • ${count} synced ${count === 1 ? 'order' : 'orders'} in cloud.`,
    };
  } catch {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      ok: false,
      latencyMs,
      orderCount: 0,
      message: 'Connection timed out or blocked. Local cache backup remains active.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Customer-side live tracker stream:
 * Uses zero-bloat native EventSource SSE on individual .../orders/{orderRef}.json
 * endpoints for this client's tracked orders, backed by a lightweight 3s polling fallback
 * if SSE closes or is unsupported.
 */
export function subscribeCustomerOrdersLive(
  orderRefs: string[],
  onOrderUpdate: (record: FirebaseOrderRecord) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const uniqueRefs = Array.from(
    new Set(orderRefs.map((r) => r.trim()).filter(Boolean))
  ).slice(0, 12);

  if (uniqueRefs.length === 0) return () => undefined;

  let disposed = false;
  const sources = new Map<string, EventSource>();
  const needsPollFallback = new Set<string>();
  const supportsSse = typeof EventSource !== 'undefined';

  const syncSingle = async (ref: string) => {
    if (disposed) return;
    const record = await fetchOrderFromFirebase(ref);
    if (!disposed && record) {
      onOrderUpdate(record);
    }
  };

  for (const ref of uniqueRefs) {
    // Immediate fetch so page load reflects offline changes right away
    void syncSingle(ref);

    if (!supportsSse) {
      needsPollFallback.add(ref);
      continue;
    }

    try {
      const es = new EventSource(buildOrderUrl(ref));
      sources.set(ref, es);

      const handleEvent = (ev: MessageEvent<string>) => {
        if (disposed) return;
        needsPollFallback.delete(ref);
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (!parsed || parsed.data === null || parsed.data === undefined) return;

          if (parsed.path === '/') {
            const coerced = coerceFirebaseOrderRecord(parsed.data);
            if (coerced) {
              onOrderUpdate(coerced);
              return;
            }
          }
          // Sub-path patch / put -> re-fetch complete order record cleanly
          void syncSingle(ref);
        } catch {
          void syncSingle(ref);
        }
      };

      es.addEventListener('put', handleEvent as EventListener);
      es.addEventListener('patch', handleEvent as EventListener);
      es.onopen = () => {
        needsPollFallback.delete(ref);
      };
      es.onerror = () => {
        needsPollFallback.add(ref);
      };
    } catch {
      needsPollFallback.add(ref);
    }
  }

  // Lightweight 3-second polling fallback for degraded SSE or mobile background wakeups
  const pollId = window.setInterval(() => {
    if (disposed || document.hidden) return;
    for (const ref of uniqueRefs) {
      const es = sources.get(ref);
      const sseOpen = es && es.readyState === EventSource.OPEN;
      if (!sseOpen || needsPollFallback.has(ref)) {
        void syncSingle(ref);
      }
    }
  }, POLL_FALLBACK_MS);

  const onVisible = () => {
    if (!disposed && !document.hidden) {
      for (const ref of uniqueRefs) {
        void syncSingle(ref);
      }
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    for (const es of sources.values()) {
      try {
        es.close();
      } catch {
        // Ignore close errors
      }
    }
    sources.clear();
  };
}

/**
 * Owner Studio -> Logs live stream:
 * Streams .../orders.json via EventSource + 3-second polling fallback so orders
 * placed on ANY customer device appear in real time inside Owner Studio.
 */
export function subscribeOwnerAllOrdersLive(
  onOrdersSnapshot: (records: FirebaseOrderRecord[]) => void,
  onSyncStatus?: (status: 'connecting' | 'live' | 'polling' | 'offline') => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let sseHealthy = false;
  let es: EventSource | null = null;

  const pullAll = async (isFallback = false) => {
    if (disposed) return;
    const list = await fetchAllOrdersFromFirebase();
    if (disposed) return;
    onOrdersSnapshot(list);
    if (isFallback && !sseHealthy) {
      onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
    }
  };

  onSyncStatus?.('connecting');
  void pullAll(false);

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(buildOrdersRootUrl());

      const handleRootStream = (ev: MessageEvent<string>) => {
        if (disposed) return;
        sseHealthy = true;
        onSyncStatus?.('live');
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (parsed && parsed.path === '/' && parsed.data && typeof parsed.data === 'object') {
            const list: FirebaseOrderRecord[] = [];
            for (const val of Object.values(parsed.data as Record<string, unknown>)) {
              const rec = coerceFirebaseOrderRecord(val);
              if (rec) list.push(rec);
            }
            list.sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            onOrdersSnapshot(list);
            return;
          }
          if (parsed && parsed.path === '/' && parsed.data === null) {
            onOrdersSnapshot([]);
            return;
          }
        } catch {
          // Fall through to full pull
        }
        void pullAll(false);
      };

      es.addEventListener('put', handleRootStream as EventListener);
      es.addEventListener('patch', handleRootStream as EventListener);
      es.onopen = () => {
        sseHealthy = true;
        onSyncStatus?.('live');
      };
      es.onerror = () => {
        sseHealthy = false;
        onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
      };
    } catch {
      sseHealthy = false;
      onSyncStatus?.('polling');
    }
  } else {
    onSyncStatus?.('polling');
  }

  const pollId = window.setInterval(() => {
    if (disposed || document.hidden) return;
    if (!sseHealthy || !es || es.readyState !== EventSource.OPEN) {
      void pullAll(true);
    }
  }, POLL_FALLBACK_MS);

  const onVisible = () => {
    if (!disposed && !document.hidden) {
      void pullAll(false);
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    if (es) {
      try {
        es.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

/**
 * Merges a live FirebaseOrderRecord into the local customer PastOrders cache.
 * Fires the 4.5s OrderDecisionModal pop-out once per claimed/rejected transition
 * guarded by localStorage key `nix_seen_alerts_{orderRef}_{status}`.
 */
export function syncRemoteFirebaseRecordToLocalOrders(
  record: FirebaseOrderRecord
): void {
  try {
    const raw = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;

    let matchedExisting: PastOrder | undefined;
    let changed = false;

    const nextOrders = parsed.map((item: PastOrder) => {
      if (!item || item.orderRef !== record.orderRef) return item;
      matchedExisting = item;

      const hydratedOld = hydratePastOrderTracking(item);
      const nextOrder = firebaseRecordToPastOrder(record, item);

      if (
        hydratedOld.lifecycle !== nextOrder.lifecycle ||
        hydratedOld.status !== nextOrder.status ||
        hydratedOld.clientName !== nextOrder.clientName ||
        hydratedOld.discordHandle !== nextOrder.discordHandle ||
        (hydratedOld.contact || '') !== (nextOrder.contact || '') ||
        hydratedOld.estimatedTotal !== nextOrder.estimatedTotal ||
        (hydratedOld.timerHours ?? 0) !== (nextOrder.timerHours ?? 0) ||
        (hydratedOld.ownerNote || '') !== (nextOrder.ownerNote || '') ||
        (hydratedOld.notes || '') !== (nextOrder.notes || '') ||
        JSON.stringify(hydratedOld.items) !== JSON.stringify(nextOrder.items) ||
        hydratedOld.tracking.seenAt !== nextOrder.tracking?.seenAt ||
        hydratedOld.tracking.claimedAt !== nextOrder.tracking?.claimedAt ||
        hydratedOld.tracking.rejectedAt !== nextOrder.tracking?.rejectedAt ||
        hydratedOld.tracking.deliveredAt !== nextOrder.tracking?.deliveredAt ||
        hydratedOld.tracking.rejection?.reason !== nextOrder.tracking?.rejection?.reason ||
        hydratedOld.tracking.rejection?.reviewNote !== nextOrder.tracking?.rejection?.reviewNote ||
        hydratedOld.tracking.rejection?.nextSteps !== nextOrder.tracking?.rejection?.nextSteps ||
        JSON.stringify(hydratedOld.tracking.dispatches) !==
          JSON.stringify(nextOrder.tracking?.dispatches)
      ) {
        changed = true;
        return nextOrder;
      }
      return item;
    });

    if (!matchedExisting) return;

    // Allow future alerts cleanly if an owner reset an order back to reviewing
    if (record.status === 'reviewing' && !record.claimedAt && !record.rejectedAt) {
      clearOrderAlertSeen(record.orderRef);
    }

    if (changed) {
      localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(nextOrders));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
      }
    }

    // Trigger 4.5s pop-out once when remote status transitions to Claimed/Approved or Rejected
    if (
      record.status === 'claimed' ||
      record.status === 'approved' ||
      record.status === 'rejected'
    ) {
      const alertStatus: 'claimed' | 'rejected' =
        record.status === 'rejected' ? 'rejected' : 'claimed';
      if (!hasSeenOrderAlert(record.orderRef, alertStatus)) {
        markOrderAlertSeen(record.orderRef, alertStatus);
        const totalCount =
          matchedExisting.itemCount ??
          matchedExisting.items.reduce((sum, it) => sum + Math.max(1, it.quantity || 1), 0);
        const rejectionDetails: OrderRejectionDetails | undefined =
          alertStatus === 'rejected'
            ? {
                reason:
                  record.rejectionReason.trim() ||
                  'Incomplete project brief or unsupported custom scope.',
                reviewNote:
                  record.rejectionHow.trim() ||
                  'Reviewed by Nix Network Production Desk.',
                nextSteps:
                  record.rejectionNextSteps.trim() ||
                  'Join our Discord desk with full references & clear deliverables to re-apply.',
                rejectedAt: record.rejectedAt || record.updatedAt,
              }
            : undefined;

        emitOrderDecisionPopup({
          orderRef: record.orderRef,
          orderId: record.orderId,
          clientName: record.clientName,
          decision: alertStatus,
          rejection: rejectionDetails,
          estimatedTotal: record.total || matchedExisting.estimatedTotal,
          itemCount: totalCount,
          timestampIso: record.updatedAt || new Date().toISOString(),
        });
      }
    }
  } catch {
    // Ignore storage sync errors cleanly
  }
}

/* -------------------------------------------------------------------------- */
/*                     BRAND SYSTEM LOGS (logs.json SYNC)                     */
/* -------------------------------------------------------------------------- */

export interface FirebaseLogRecord {
  id: string;
  timestampIso: string;
  category: 'ORDER' | 'DECISION' | 'CATALOG' | 'THEME_COPY' | 'SECURITY' | 'SYSTEM';
  type: string;
  badgeLabel: string;
  headline: string;
  subtitle: string;
  actor: string;
  refId: string;
  discordHandle?: string;
  contact?: string;
  valueSummary: string;
  severity?: 'normal' | 'warning' | 'danger';
  firebaseSynced?: boolean;
  deviceLabel?: string;
}

function buildLogItemUrl(logId: string, dbUrl?: string): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/logs/${encodeOrderPathKey(logId)}.json`;
}

function buildLogsRootUrl(dbUrl?: string, query = ''): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/logs.json${query}`;
}

function coerceFirebaseLogRecord(raw: unknown): FirebaseLogRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  if (!id) return null;

  const catRaw = r.category;
  const category: FirebaseLogRecord['category'] =
    catRaw === 'ORDER' ||
    catRaw === 'DECISION' ||
    catRaw === 'CATALOG' ||
    catRaw === 'THEME_COPY' ||
    catRaw === 'SECURITY' ||
    catRaw === 'SYSTEM'
      ? catRaw
      : 'SYSTEM';

  return {
    id,
    timestampIso:
      typeof r.timestampIso === 'string' && r.timestampIso
        ? r.timestampIso
        : new Date().toISOString(),
    category,
    type: typeof r.type === 'string' && r.type ? r.type : 'SYSTEM_EVENT',
    badgeLabel:
      typeof r.badgeLabel === 'string' && r.badgeLabel
        ? r.badgeLabel
        : '📡 WEBHOOK / SYNC',
    headline: typeof r.headline === 'string' ? r.headline : 'System Event',
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : '',
    actor: typeof r.actor === 'string' && r.actor ? r.actor : 'Nix Network',
    refId: typeof r.refId === 'string' && r.refId ? r.refId : id,
    discordHandle: typeof r.discordHandle === 'string' ? r.discordHandle : undefined,
    contact: typeof r.contact === 'string' ? r.contact : undefined,
    valueSummary:
      typeof r.valueSummary === 'string' && r.valueSummary
        ? r.valueSummary
        : typeof r.subtitle === 'string'
        ? r.subtitle
        : 'Completed',
    severity:
      r.severity === 'warning' || r.severity === 'danger' ? r.severity : 'normal',
    firebaseSynced: true,
    deviceLabel: typeof r.deviceLabel === 'string' ? r.deviceLabel : undefined,
  };
}

export async function pushSystemLogToFirebase(
  record: FirebaseLogRecord
): Promise<boolean> {
  const payload: FirebaseLogRecord = {
    ...record,
    firebaseSynced: true,
  };
  const res = await fetchJsonWithTimeout<FirebaseLogRecord>(
    buildLogItemUrl(record.id),
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );

  const webhookUrl = getActiveSystemLogsWebhookUrl();
  if (webhookUrl) {
    const color =
      record.severity === 'danger'
        ? 15548997
        : record.severity === 'warning'
        ? 16753920
        : 59002;
    void fetchJsonWithTimeout(
      webhookUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Nix Network • Audit Telemetry',
          embeds: [
            {
              color,
              title: `${record.badgeLabel} — ${record.headline}`,
              fields: [
                { name: 'Ref / Event ID', value: `\`${record.refId}\``, inline: true },
                { name: 'Client / Actor', value: record.actor, inline: true },
                ...(record.discordHandle
                  ? [{ name: 'Discord', value: `\`${record.discordHandle}\``, inline: true }]
                  : []),
                { name: 'Summary', value: record.valueSummary.slice(0, 900), inline: false },
              ],
              timestamp: record.timestampIso,
              footer: { text: 'Nix Network • Brand Telemetry' },
            },
          ],
        }),
      },
      4500
    );
  }

  return res !== null;
}

export async function fetchAllSystemLogsFromFirebase(
  dbUrl?: string
): Promise<FirebaseLogRecord[]> {
  const raw = await fetchJsonWithTimeout<Record<string, unknown> | null>(
    buildLogsRootUrl(dbUrl),
    { method: 'GET' }
  );
  if (!raw || typeof raw !== 'object') return [];
  const list: FirebaseLogRecord[] = [];
  for (const val of Object.values(raw)) {
    const coerced = coerceFirebaseLogRecord(val);
    if (coerced) list.push(coerced);
  }
  return list.sort(
    (a, b) => new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime()
  );
}

export async function deleteSystemLogInFirebase(logId: string): Promise<boolean> {
  if (!logId.trim()) return false;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(buildLogItemUrl(logId), {
      method: 'DELETE',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearAllSystemLogsInFirebase(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(buildLogsRootUrl(), {
      method: 'DELETE',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export function subscribeOwnerSystemLogsLive(
  onLogsSnapshot: (records: FirebaseLogRecord[]) => void,
  onSyncStatus?: (status: 'connecting' | 'live' | 'polling' | 'offline') => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let sseHealthy = false;
  let es: EventSource | null = null;

  const pullAll = async (isFallback = false) => {
    if (disposed) return;
    const list = await fetchAllSystemLogsFromFirebase();
    if (disposed) return;
    onLogsSnapshot(list);
    if (isFallback && !sseHealthy) {
      onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
    }
  };

  onSyncStatus?.('connecting');
  void pullAll(false);

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(buildLogsRootUrl());

      const handleRootStream = (ev: MessageEvent<string>) => {
        if (disposed) return;
        sseHealthy = true;
        onSyncStatus?.('live');
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (parsed && parsed.path === '/' && parsed.data && typeof parsed.data === 'object') {
            const list: FirebaseLogRecord[] = [];
            for (const val of Object.values(parsed.data as Record<string, unknown>)) {
              const rec = coerceFirebaseLogRecord(val);
              if (rec) list.push(rec);
            }
            list.sort(
              (a, b) =>
                new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime()
            );
            onLogsSnapshot(list);
            return;
          }
          if (parsed && parsed.path === '/' && parsed.data === null) {
            onLogsSnapshot([]);
            return;
          }
        } catch {
          // Fall through to full pull
        }
        void pullAll(false);
      };

      es.addEventListener('put', handleRootStream as EventListener);
      es.addEventListener('patch', handleRootStream as EventListener);
      es.onopen = () => {
        sseHealthy = true;
        onSyncStatus?.('live');
      };
      es.onerror = () => {
        sseHealthy = false;
        onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
      };
    } catch {
      sseHealthy = false;
      onSyncStatus?.('polling');
    }
  } else {
    onSyncStatus?.('polling');
  }

  const pollId = window.setInterval(() => {
    if (disposed || document.hidden) return;
    if (!sseHealthy || !es || es.readyState !== EventSource.OPEN) {
      void pullAll(true);
    }
  }, POLL_FALLBACK_MS);

  const onVisible = () => {
    if (!disposed && !document.hidden) {
      void pullAll(false);
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    if (es) {
      try {
        es.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

/**
 * Canonical executive workflow mutator used by Owner Studio -> Orders tab
 * AND by the Telegram ?deskOrder=... Quick Decision Overlay.
 * Patches Firebase orders/{orderRef}.json, syncs local cache + popup alerts,
 * and pushes a structured audit log entry to Firebase logs.json.
 */
export async function applyOrderDecisionWithSync(
  record: FirebaseOrderRecord,
  action: OrderWorkflowAction,
  options?: {
    reason?: string;
    reviewNote?: string;
    nextSteps?: string;
    actor?: string;
    role?: 'owner' | 'manager';
  }
): Promise<{
  updatedRecord: FirebaseOrderRecord;
  logRecord: FirebaseLogRecord;
}> {
  const isManager = options?.role === 'manager';
  if (isManager && !isManagerActionAllowed(action)) {
    throw new Error('Permission denied: Managers may only mark seen, claim, approve & start, or reject orders.');
  }

  const sanitizedOptions = options
    ? {
        ...options,
        reason: options.reason !== undefined ? sanitizeTextInput(options.reason, 400) : undefined,
        reviewNote:
          options.reviewNote !== undefined ? sanitizeTextInput(options.reviewNote, 500) : undefined,
        nextSteps:
          options.nextSteps !== undefined ? sanitizeTextInput(options.nextSteps, 500) : undefined,
      }
    : undefined;

  const pastOrder = firebaseRecordToPastOrder(record);
  const hydrated = hydratePastOrderTracking(pastOrder);
  const mutation = applyLifecycleMutation(
    hydrated.lifecycle,
    hydrated.tracking,
    action,
    sanitizedOptions
  );
  const nowIso = new Date().toISOString();

  let status: FirebaseOrderStatus = record.status;
  let deliveryStatus: FirebaseDeliveryStatus = record.deliveryStatus;
  let claimedAt = record.claimedAt;
  let rejectedAt = record.rejectedAt;
  let deliveredAt = record.deliveredAt;
  let rejectionReason = record.rejectionReason;
  let rejectionHow = record.rejectionHow;
  let rejectionNextSteps = record.rejectionNextSteps;
  const seenAt = mutation.tracking.seenAt || nowIso;

  let badgeLabel = '👁️ SEEN';
  let headlineAction = 'Marked Seen';
  let decisionType = 'ORDER_SEEN';
  let severity: FirebaseLogRecord['severity'] = 'normal';

  if (action === 'mark_seen') {
    badgeLabel = '👁️ SEEN';
    headlineAction = `Order Marked Seen • ${record.orderRef}`;
    decisionType = 'ORDER_SEEN';
  } else if (action === 'claim') {
    status = 'claimed';
    deliveryStatus = 'processing';
    claimedAt = mutation.tracking.claimedAt || nowIso;
    rejectedAt = null;
    rejectionReason = '';
    rejectionHow = '';
    rejectionNextSteps = '';
    badgeLabel = '✅ CLAIMED';
    headlineAction = `Order Claimed • ${record.orderRef}`;
    decisionType = 'ORDER_CLAIMED';
  } else if (action === 'approve_start') {
    status = 'approved';
    deliveryStatus = 'in_production';
    claimedAt = mutation.tracking.claimedAt || nowIso;
    rejectedAt = null;
    rejectionReason = '';
    rejectionHow = '';
    rejectionNextSteps = '';
    badgeLabel = '🚀 APPROVED';
    headlineAction = `Approved & Started Production • ${record.orderRef}`;
    decisionType = 'ORDER_APPROVED';
  } else if (action === 'deliver') {
    status = 'claimed';
    deliveryStatus = 'delivered';
    claimedAt = mutation.tracking.claimedAt || nowIso;
    deliveredAt = mutation.tracking.deliveredAt || nowIso;
    rejectedAt = null;
    rejectionReason = '';
    rejectionHow = '';
    rejectionNextSteps = '';
    badgeLabel = '📦 DELIVERED';
    headlineAction = `Marked Delivered / Reached • ${record.orderRef}`;
    decisionType = 'ORDER_DELIVERED';
  } else if (action === 'reject') {
    status = 'rejected';
    deliveryStatus = 'halted';
    rejectedAt = mutation.tracking.rejectedAt || nowIso;
    claimedAt = null;
    deliveredAt = null;
    rejectionReason = mutation.tracking.rejection?.reason ?? '';
    rejectionHow = mutation.tracking.rejection?.reviewNote ?? '';
    rejectionNextSteps = mutation.tracking.rejection?.nextSteps ?? '';
    badgeLabel = '❌ REJECTED';
    headlineAction = `Order Rejected • ${record.orderRef}`;
    decisionType = 'ORDER_REJECTED';
    severity = 'danger';
  } else {
    status = 'reviewing';
    deliveryStatus = 'processing';
    claimedAt = null;
    rejectedAt = null;
    deliveredAt = null;
    rejectionReason = '';
    rejectionHow = '';
    rejectionNextSteps = '';
    badgeLabel = '🔄 RESET REVIEW';
    headlineAction = `Reset to Under Review • ${record.orderRef}`;
    decisionType = 'ORDER_RESET';
    severity = 'warning';
  }

  const updatedBy = isManager
    ? 'Manager'
    : options?.actor === 'Telegram Desk'
    ? 'Owner (Telegram Desk)'
    : 'Owner (Admin)';

  const updatedRecord: FirebaseOrderRecord = {
    ...record,
    seenAt,
    status,
    deliveryStatus,
    claimedAt,
    rejectedAt,
    deliveredAt,
    rejectionReason,
    rejectionHow,
    rejectionNextSteps,
    updatedAt: nowIso,
    updatedBy,
  };

  // Sync local Past Orders cache if this device placed this order
  try {
    const rawOrders = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (rawOrders) {
      const parsed = JSON.parse(rawOrders);
      if (Array.isArray(parsed)) {
        let localChanged = false;
        const nextList = parsed.map((o: PastOrder) => {
          if (o && o.orderRef === record.orderRef) {
            localChanged = true;
            return {
              ...firebaseRecordToPastOrder(updatedRecord, o),
              tracking: {
                ...mutation.tracking,
                pendingClientPopup: null,
              },
            };
          }
          return o;
        });
        if (localChanged) {
          localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(nextList));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
          }
        }
      }
    }
  } catch {
    // Ignore local cache update failures
  }

  if (action === 'claim' || action === 'approve_start') {
    markOrderAlertSeen(record.orderRef, 'claimed');
  } else if (action === 'reject') {
    markOrderAlertSeen(record.orderRef, 'rejected');
  } else if (action === 'reset_review') {
    clearOrderAlertSeen(record.orderRef);
  }

  if (mutation.decisionPopup) {
    const totalCount = record.items.reduce(
      (sum, it) => sum + Math.max(1, it.quantity || 1),
      0
    );
    emitOrderDecisionPopup({
      orderRef: record.orderRef,
      orderId: record.orderId,
      clientName: record.clientName,
      decision: mutation.decisionPopup,
      rejection: mutation.tracking.rejection,
      estimatedTotal: record.total,
      itemCount: totalCount,
      timestampIso: nowIso,
    });
  }

  const itemCount = record.items.reduce((s, it) => s + Math.max(1, it.quantity || 1), 0);
  const valueSummary =
    action === 'reject' && rejectionReason
      ? `${itemCount} item(s) • ${record.total} • Reason: ${rejectionReason}`
      : `${itemCount} item(s) • ${record.total} • Status updated cleanly`;

  const logRecord: FirebaseLogRecord = {
    id: `log-dec-${record.orderRef}-${Date.now().toString(36)}`,
    timestampIso: nowIso,
    category: 'DECISION',
    type: decisionType,
    badgeLabel: isManager ? '🛡️ MANAGER ACTION' : badgeLabel,
    headline: isManager ? `Manager Action • ${headlineAction}` : headlineAction,
    subtitle: `${updatedBy} • Client: ${record.clientName} (${record.discordHandle})`,
    actor: isManager ? 'Manager' : record.clientName || options?.actor || 'Owner (Admin)',
    refId: record.orderRef.startsWith('#') ? record.orderRef : `#${record.orderRef}`,
    discordHandle: record.discordHandle,
    contact: record.contact || record.discordHandle,
    valueSummary,
    severity,
    firebaseSynced: true,
    deviceLabel: isManager
      ? 'Manager Order Desk'
      : options?.actor === 'Telegram Desk'
      ? 'Telegram Quick Desk'
      : 'Owner Studio',
  };

  await Promise.allSettled([
    patchOrderInFirebase(record.orderRef, {
      seenAt,
      status,
      deliveryStatus,
      claimedAt,
      rejectedAt,
      deliveredAt,
      rejectionReason,
      rejectionHow,
      rejectionNextSteps,
      updatedAt: nowIso,
      updatedBy,
    }),
    pushSystemLogToFirebase(logRecord),
  ]);

  return { updatedRecord, logRecord };
}

/**
 * Strictly isolated mutator exposed to the Manager Order Desk.
 * Enforces the 4-action allowlist and always stamps updatedBy: "Manager".
 */
export async function applyManagerOrderDecisionWithSync(
  record: FirebaseOrderRecord,
  action: ManagerAllowedAction,
  options?: {
    reason?: string;
    reviewNote?: string;
    nextSteps?: string;
  }
): Promise<{
  updatedRecord: FirebaseOrderRecord;
  logRecord: FirebaseLogRecord;
}> {
  if (!isManagerActionAllowed(action)) {
    throw new Error('Permission denied: Action is restricted to the Owner.');
  }
  return applyOrderDecisionWithSync(record, action, {
    ...options,
    actor: 'Manager',
    role: 'manager',
  });
}

/* -------------------------------------------------------------------------- */
/*                  OWNER ORDER EDIT & REMOVAL (LIVE RTDB SYNC)               */
/* -------------------------------------------------------------------------- */

export interface OrderEditPatch {
  clientName: string;
  discordHandle: string;
  contact: string;
  total: string;
  items: ReceiptLineItem[];
  timerHours: number;
  ownerNote: string;
  notes: string;
  actor?: string;
}

export async function updateOrderDetailsWithSync(
  record: FirebaseOrderRecord,
  patch: OrderEditPatch
): Promise<{
  updatedRecord: FirebaseOrderRecord;
  logRecord: FirebaseLogRecord;
}> {
  const nowIso = new Date().toISOString();
  const cleanDiscord = patch.discordHandle.trim();
  const normalizedDiscord = cleanDiscord
    ? cleanDiscord.startsWith('@')
      ? cleanDiscord
      : `@${cleanDiscord}`
    : record.discordHandle;

  const safeHours =
    Number.isFinite(patch.timerHours) && patch.timerHours >= 1 && patch.timerHours <= 720
      ? Math.round(patch.timerHours)
      : record.timerHours || 24;

  const cleanedItems: ReceiptLineItem[] = patch.items.map((it) => ({
    ...it,
    title: it.title.trim() || 'Studio Service',
    amountLabel: it.amountLabel.trim() || '₹0',
    ...(it.lineNote?.trim() ? { lineNote: it.lineNote.trim() } : { lineNote: undefined }),
  }));

  const updatedRecord: FirebaseOrderRecord = {
    ...record,
    clientName: patch.clientName.trim() || record.clientName,
    discordHandle: normalizedDiscord,
    contact: patch.contact.trim() || normalizedDiscord,
    total: patch.total.trim() || record.total,
    items: cleanedItems,
    timerHours: safeHours,
    ownerNote: patch.ownerNote.trim(),
    notes: patch.notes.trim(),
    updatedAt: nowIso,
  };

  // Sync local Past Orders cache immediately if this device placed the order
  try {
    const rawOrders = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (rawOrders) {
      const parsed = JSON.parse(rawOrders);
      if (Array.isArray(parsed)) {
        let localChanged = false;
        const nextList = parsed.map((o: PastOrder) => {
          if (o && o.orderRef === record.orderRef) {
            localChanged = true;
            return firebaseRecordToPastOrder(updatedRecord, o);
          }
          return o;
        });
        if (localChanged) {
          localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(nextList));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
          }
        }
      }
    }
  } catch {
    // Ignore local storage sync failures
  }

  const changedParts: string[] = [];
  if (updatedRecord.total !== record.total) changedParts.push(`Total → ${updatedRecord.total}`);
  if (updatedRecord.timerHours !== record.timerHours) {
    changedParts.push(`Timer → ${updatedRecord.timerHours}h`);
  }
  if (updatedRecord.ownerNote && updatedRecord.ownerNote !== (record.ownerNote || '')) {
    changedParts.push('Owner Note updated');
  }
  if (updatedRecord.clientName !== record.clientName) {
    changedParts.push(`Client → ${updatedRecord.clientName}`);
  }
  const summarySuffix =
    changedParts.length > 0 ? changedParts.join(' • ') : 'Order fields updated live';

  const logRecord: FirebaseLogRecord = {
    id: `log-edit-${record.orderRef}-${Date.now().toString(36)}`,
    timestampIso: nowIso,
    category: 'ORDER',
    type: 'ORDER_EDITED',
    badgeLabel: '✏️ ORDER EDITED',
    headline: `Order Edited • ${record.orderRef}`,
    subtitle: `${patch.actor || 'Owner (Admin)'} • Client: ${updatedRecord.clientName} (${updatedRecord.discordHandle})`,
    actor: updatedRecord.clientName || patch.actor || 'Owner (Admin)',
    refId: record.orderRef.startsWith('#') ? record.orderRef : `#${record.orderRef}`,
    discordHandle: updatedRecord.discordHandle,
    contact: updatedRecord.contact,
    valueSummary: `${updatedRecord.total} • Timer ${updatedRecord.timerHours}h • ${summarySuffix}`,
    severity: 'normal',
    firebaseSynced: true,
    deviceLabel: patch.actor === 'Telegram Desk' ? 'Telegram Quick Desk' : 'Owner Studio',
  };

  await Promise.allSettled([
    patchOrderInFirebase(record.orderRef, {
      clientName: updatedRecord.clientName,
      discordHandle: updatedRecord.discordHandle,
      contact: updatedRecord.contact,
      total: updatedRecord.total,
      items: updatedRecord.items,
      timerHours: updatedRecord.timerHours,
      ownerNote: updatedRecord.ownerNote ?? '',
      notes: updatedRecord.notes,
      updatedAt: nowIso,
    }),
    pushSystemLogToFirebase(logRecord),
  ]);

  return { updatedRecord, logRecord };
}

export async function removeOrderWithSync(
  record: FirebaseOrderRecord,
  actor = 'Owner (Admin)'
): Promise<FirebaseLogRecord> {
  try {
    const raw = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const next = parsed.filter((o: PastOrder) => o?.orderRef !== record.orderRef);
        localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
      }
    }
  } catch {
    // Ignore local storage cleanup errors
  }

  const nowIso = new Date().toISOString();
  const itemCount = record.items.reduce((s, it) => s + Math.max(1, it.quantity || 1), 0);

  const logRecord: FirebaseLogRecord = {
    id: `log-rem-${record.orderRef}-${Date.now().toString(36)}`,
    timestampIso: nowIso,
    category: 'ORDER',
    type: 'ORDER_REMOVED',
    badgeLabel: '🗑️ ORDER REMOVED',
    headline: `Order Removed • ${record.orderRef}`,
    subtitle: `${actor} • Client: ${record.clientName} (${record.discordHandle})`,
    actor: record.clientName,
    refId: record.orderRef.startsWith('#') ? record.orderRef : `#${record.orderRef}`,
    discordHandle: record.discordHandle,
    contact: record.contact || record.discordHandle,
    valueSummary: `${itemCount} item(s) • ${record.total} • Deleted from Firebase & Orders Desk`,
    severity: 'warning',
    firebaseSynced: true,
    deviceLabel: 'Owner Studio • Orders Desk',
  };

  await Promise.allSettled([
    deleteOrderInFirebase(record.orderRef),
    pushSystemLogToFirebase(logRecord),
  ]);

  return logRecord;
}

/* -------------------------------------------------------------------------- */
/*              USER BLOCK / ANTI-SPAM BAN SYSTEM (blockedUsers.json)         */
/* -------------------------------------------------------------------------- */

export interface BlockedUserRecord {
  id: string;
  discordHandle?: string;
  contact?: string;
  clientUid?: string;
  clientName?: string;
  reason?: string;
  blockedAt: string;
  blockedBy?: string;
}

function buildBlockedUserItemUrl(blockId: string, dbUrl?: string): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/blockedUsers/${encodeOrderPathKey(blockId)}.json`;
}

function buildBlockedUsersRootUrl(dbUrl?: string, query = ''): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/blockedUsers.json${query}`;
}

export function normalizeDiscordHandleKey(handle?: string): string {
  if (!handle) return '';
  return handle.trim().replace(/^@+/, '').toLowerCase();
}

function extractContactTokens(contact?: string): {
  email: string;
  digits: string;
  rawClean: string;
} {
  if (!contact) return { email: '', digits: '', rawClean: '' };
  const stripped = contact
    .replace(/^(whatsapp|email|phone|tel)\s*:\s*/i, '')
    .trim();
  const lower = stripped.toLowerCase();
  if (lower.includes('@')) {
    return { email: lower, digits: '', rawClean: lower };
  }
  const digits = stripped.replace(/\D/g, '');
  return { email: '', digits, rawClean: lower };
}

function contactsMatch(a?: string, b?: string): boolean {
  const ta = extractContactTokens(a);
  const tb = extractContactTokens(b);
  if (!ta.rawClean || !tb.rawClean) return false;
  if (ta.email && tb.email) return ta.email === tb.email;
  if (ta.digits.length >= 7 && tb.digits.length >= 7) {
    if (ta.digits === tb.digits) return true;
    const minTail = Math.min(10, ta.digits.length, tb.digits.length);
    return (
      minTail >= 7 &&
      ta.digits.slice(-minTail) === tb.digits.slice(-minTail)
    );
  }
  return ta.rawClean === tb.rawClean;
}

function coerceBlockedUserRecord(raw: unknown, fallbackId?: string): BlockedUserRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.trim()
      : fallbackId?.trim() || '';
  if (!id) return null;

  const discordHandle =
    typeof r.discordHandle === 'string' && r.discordHandle.trim()
      ? r.discordHandle.trim()
      : undefined;
  const contact =
    typeof r.contact === 'string' && r.contact.trim()
      ? r.contact.trim()
      : undefined;
  const clientUid =
    typeof r.clientUid === 'string' && r.clientUid.trim()
      ? r.clientUid.trim()
      : undefined;

  if (!discordHandle && !contact && !clientUid) return null;

  return {
    id,
    discordHandle,
    contact,
    clientUid,
    clientName:
      typeof r.clientName === 'string' && r.clientName.trim()
        ? r.clientName.trim()
        : undefined,
    reason:
      typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim() : undefined,
    blockedAt:
      typeof r.blockedAt === 'string' && r.blockedAt
        ? r.blockedAt
        : new Date().toISOString(),
    blockedBy:
      typeof r.blockedBy === 'string' && r.blockedBy.trim()
        ? r.blockedBy.trim()
        : 'Owner (Admin)',
  };
}

function readBlockedCache(): BlockedUserRecord[] {
  try {
    const raw = localStorage.getItem(BLOCKED_USERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => coerceBlockedUserRecord(item))
      .filter((x): x is BlockedUserRecord => x !== null);
  } catch {
    return [];
  }
}

function writeBlockedCache(list: BlockedUserRecord[]): void {
  try {
    localStorage.setItem(BLOCKED_USERS_CACHE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchAllBlockedUsersFromFirebase(
  dbUrl?: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<BlockedUserRecord[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildBlockedUsersRootUrl(dbUrl), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return readBlockedCache();
    const raw = (await res.json()) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') {
      writeBlockedCache([]);
      return [];
    }
    const list: BlockedUserRecord[] = [];
    for (const [key, val] of Object.entries(raw)) {
      const coerced = coerceBlockedUserRecord(val, key);
      if (coerced) list.push(coerced);
    }
    list.sort(
      (a, b) => new Date(b.blockedAt).getTime() - new Date(a.blockedAt).getTime()
    );
    writeBlockedCache(list);
    return list;
  } catch {
    return readBlockedCache();
  } finally {
    window.clearTimeout(timer);
  }
}

export function subscribeOwnerBlockedUsersLive(
  onSnapshot: (records: BlockedUserRecord[]) => void,
  onSyncStatus?: (status: 'connecting' | 'live' | 'polling' | 'offline') => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let sseHealthy = false;
  let es: EventSource | null = null;

  const pullAll = async (isFallback = false) => {
    if (disposed) return;
    const list = await fetchAllBlockedUsersFromFirebase();
    if (disposed) return;
    onSnapshot(list);
    if (isFallback && !sseHealthy) {
      onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
    }
  };

  onSyncStatus?.('connecting');
  void pullAll(false);

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(buildBlockedUsersRootUrl());

      const handleRootStream = (ev: MessageEvent<string>) => {
        if (disposed) return;
        sseHealthy = true;
        onSyncStatus?.('live');
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (parsed && parsed.path === '/' && parsed.data && typeof parsed.data === 'object') {
            const list: BlockedUserRecord[] = [];
            for (const [key, val] of Object.entries(
              parsed.data as Record<string, unknown>
            )) {
              const rec = coerceBlockedUserRecord(val, key);
              if (rec) list.push(rec);
            }
            list.sort(
              (a, b) =>
                new Date(b.blockedAt).getTime() - new Date(a.blockedAt).getTime()
            );
            writeBlockedCache(list);
            onSnapshot(list);
            return;
          }
          if (parsed && parsed.path === '/' && parsed.data === null) {
            writeBlockedCache([]);
            onSnapshot([]);
            return;
          }
        } catch {
          // Fall through
        }
        void pullAll(false);
      };

      es.addEventListener('put', handleRootStream as EventListener);
      es.addEventListener('patch', handleRootStream as EventListener);
      es.onopen = () => {
        sseHealthy = true;
        onSyncStatus?.('live');
      };
      es.onerror = () => {
        sseHealthy = false;
        onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
      };
    } catch {
      sseHealthy = false;
      onSyncStatus?.('polling');
    }
  } else {
    onSyncStatus?.('polling');
  }

  const pollId = window.setInterval(() => {
    if (disposed || document.hidden) return;
    if (!sseHealthy || !es || es.readyState !== EventSource.OPEN) {
      void pullAll(true);
    }
  }, POLL_FALLBACK_MS);

  const onVisible = () => {
    if (!disposed && !document.hidden) {
      void pullAll(false);
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    if (es) {
      try {
        es.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

export async function blockUserInFirebase(input: {
  discordHandle?: string;
  contact?: string;
  clientUid?: string;
  clientName?: string;
  reason?: string;
  actor?: string;
}): Promise<{ record: BlockedUserRecord; logRecord: FirebaseLogRecord }> {
  const nowIso = new Date().toISOString();
  const cleanDiscordRaw = input.discordHandle?.trim() || '';
  const cleanDiscord = cleanDiscordRaw
    ? cleanDiscordRaw.startsWith('@')
      ? cleanDiscordRaw
      : `@${cleanDiscordRaw}`
    : undefined;
  const cleanContact = input.contact?.trim() || undefined;
  const cleanUid = input.clientUid?.trim() || undefined;
  const cleanReason = input.reason?.trim() || undefined;

  const blockId = `blk-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  const record: BlockedUserRecord = {
    id: blockId,
    ...(cleanDiscord ? { discordHandle: cleanDiscord } : {}),
    ...(cleanContact ? { contact: cleanContact } : {}),
    ...(cleanUid ? { clientUid: cleanUid } : {}),
    ...(input.clientName?.trim() ? { clientName: input.clientName.trim() } : {}),
    ...(cleanReason ? { reason: cleanReason } : {}),
    blockedAt: nowIso,
    blockedBy: input.actor || 'Owner (Admin)',
  };

  const cached = readBlockedCache();
  writeBlockedCache([record, ...cached.filter((b) => b.id !== record.id)]);

  const targetSummaryParts = [
    cleanDiscord,
    cleanContact,
    cleanUid ? `UID:${cleanUid}` : '',
  ].filter(Boolean);

  const logRecord: FirebaseLogRecord = {
    id: `log-blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: nowIso,
    category: 'SECURITY',
    type: 'USER_BLOCKED',
    badgeLabel: '🚫 USER BLOCKED',
    headline: `Blocked ${cleanDiscord || cleanContact || cleanUid || 'User'}`,
    subtitle: `${input.actor || 'Owner (Admin)'} • ${cleanReason || 'Anti-spam / Storefront restriction'}`,
    actor: input.clientName?.trim() || cleanDiscord || cleanContact || 'Client',
    refId: cleanUid || cleanDiscord || blockId,
    discordHandle: cleanDiscord,
    contact: cleanContact,
    valueSummary: `${targetSummaryParts.join(' • ')}${cleanReason ? ` • Reason: ${cleanReason}` : ''}`,
    severity: 'danger',
    firebaseSynced: true,
    deviceLabel: 'Owner Studio • Security',
  };

  await Promise.allSettled([
    fetchJsonWithTimeout<BlockedUserRecord>(buildBlockedUserItemUrl(blockId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    }),
    pushSystemLogToFirebase(logRecord),
  ]);

  return { record, logRecord };
}

export async function unblockUserInFirebase(
  record: BlockedUserRecord,
  actor = 'Owner (Admin)'
): Promise<FirebaseLogRecord> {
  const nowIso = new Date().toISOString();
  const cached = readBlockedCache();
  writeBlockedCache(cached.filter((b) => b.id !== record.id));

  const logRecord: FirebaseLogRecord = {
    id: `log-unblk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: nowIso,
    category: 'SECURITY',
    type: 'USER_UNBLOCKED',
    badgeLabel: '✅ USER UNBLOCKED',
    headline: `Unblocked ${record.discordHandle || record.contact || record.clientUid || 'Entry'}`,
    subtitle: `${actor} • Restored storefront checkout access`,
    actor: record.clientName || record.discordHandle || 'Client',
    refId: record.discordHandle || record.clientUid || record.id,
    discordHandle: record.discordHandle,
    contact: record.contact,
    valueSummary: `Ban lifted for ${[record.discordHandle, record.contact, record.clientUid].filter(Boolean).join(' • ')}`,
    severity: 'normal',
    firebaseSynced: true,
    deviceLabel: 'Owner Studio • Security',
  };

  await Promise.allSettled([
    (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        await fetch(buildBlockedUserItemUrl(record.id), {
          method: 'DELETE',
          signal: controller.signal,
        });
        window.clearTimeout(timer);
      } catch {
        // Ignore delete failures
      }
    })(),
    pushSystemLogToFirebase(logRecord),
  ]);

  return logRecord;
}

export async function checkBlockedUserForCheckout(params: {
  clientUid?: string;
  discordHandle?: string;
  contact?: string;
  rawPhone?: string;
  rawEmail?: string;
}): Promise<{ blocked: boolean; reason?: string }> {
  const blockedList = await fetchAllBlockedUsersFromFirebase(undefined, 3200);
  if (blockedList.length === 0) return { blocked: false };

  const uidNorm = (params.clientUid || '').trim().toLowerCase();
  const discordNorm = normalizeDiscordHandleKey(params.discordHandle);

  for (const entry of blockedList) {
    if (uidNorm && entry.clientUid && entry.clientUid.trim().toLowerCase() === uidNorm) {
      return { blocked: true, reason: entry.reason };
    }
    const entryDiscordNorm = normalizeDiscordHandleKey(entry.discordHandle);
    if (discordNorm && entryDiscordNorm && discordNorm === entryDiscordNorm) {
      return { blocked: true, reason: entry.reason };
    }
    if (entry.contact) {
      if (
        contactsMatch(entry.contact, params.contact) ||
        contactsMatch(entry.contact, params.rawPhone) ||
        contactsMatch(entry.contact, params.rawEmail)
      ) {
        return { blocked: true, reason: entry.reason };
      }
    }
  }

  return { blocked: false };
}

/* -------------------------------------------------------------------------- */
/*       SECURITY SETTINGS GOVERNANCE (/settings/security.json + LIVE SSE)    */
/* -------------------------------------------------------------------------- */

function buildSecuritySettingsUrl(dbUrl?: string): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/settings/security.json`;
}

export async function fetchSecuritySettingsFromFirebase(
  dbUrl?: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<SecuritySettingsRecord> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildSecuritySettingsUrl(dbUrl), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return readCachedSecuritySettings();
    }
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') {
      const cached = readCachedSecuritySettings();
      return cached ?? createDefaultSecuritySettings();
    }
    const coerced = coerceSecuritySettings(raw, readCachedSecuritySettings());
    writeCachedSecuritySettings(coerced);
    return coerced;
  } catch {
    return readCachedSecuritySettings();
  } finally {
    window.clearTimeout(timer);
  }
}

export async function patchSecuritySettingsInFirebase(
  patch: Partial<SecuritySettingsRecord>,
  dbUrl?: string
): Promise<SecuritySettingsRecord> {
  const current = readCachedSecuritySettings();
  const next = coerceSecuritySettings(
    {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    },
    current
  );
  writeCachedSecuritySettings(next);

  await fetchJsonWithTimeout<Partial<SecuritySettingsRecord>>(buildSecuritySettingsUrl(dbUrl), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next),
  });

  if (patch.ownerPassHash) {
    const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
    void fetchJsonWithTimeout(`${base}/settings.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerPassHash: patch.ownerPassHash,
        ownerPassUpdatedAt: next.ownerPassUpdatedAt,
      }),
    }).catch(() => undefined);
  }

  return next;
}

export function subscribeSecuritySettingsLive(
  onUpdate: (settings: SecuritySettingsRecord) => void,
  onSyncStatus?: (status: 'connecting' | 'live' | 'polling' | 'offline') => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let sseHealthy = false;
  let es: EventSource | null = null;

  const pull = async (isFallback = false) => {
    if (disposed) return;
    const latest = await fetchSecuritySettingsFromFirebase();
    if (disposed) return;
    onUpdate(latest);
    if (isFallback && !sseHealthy) {
      onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
    }
  };

  onSyncStatus?.('connecting');
  // Emit cached immediately so UI stays snappy
  onUpdate(readCachedSecuritySettings());
  void pull(false);

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(buildSecuritySettingsUrl());
      const handleStream = (ev: MessageEvent<string>) => {
        if (disposed) return;
        sseHealthy = true;
        onSyncStatus?.('live');
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (parsed && parsed.path === '/' && parsed.data && typeof parsed.data === 'object') {
            const next = coerceSecuritySettings(parsed.data, readCachedSecuritySettings());
            writeCachedSecuritySettings(next);
            onUpdate(next);
            return;
          }
        } catch {
          // Fall back to direct GET
        }
        void pull(false);
      };
      es.addEventListener('put', handleStream as EventListener);
      es.addEventListener('patch', handleStream as EventListener);
      es.onopen = () => {
        sseHealthy = true;
        onSyncStatus?.('live');
      };
      es.onerror = () => {
        sseHealthy = false;
        onSyncStatus?.(navigator.onLine === false ? 'offline' : 'polling');
      };
    } catch {
      sseHealthy = false;
      onSyncStatus?.('polling');
    }
  } else {
    onSyncStatus?.('polling');
  }

  const pollId = window.setInterval(() => {
    if (disposed || document.hidden) return;
    if (!sseHealthy || !es || es.readyState !== EventSource.OPEN) {
      void pull(true);
    }
  }, POLL_FALLBACK_MS);

  const onVisible = () => {
    if (!disposed && !document.hidden) {
      void pull(false);
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    disposed = true;
    window.clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    if (es) {
      try {
        es.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

export async function pushSecurityAlertLog(params: {
  type: string;
  headline: string;
  subtitle: string;
  badgeLabel?: string;
  actor?: string;
  deviceLabel?: string;
  severity?: 'normal' | 'warning' | 'danger';
  valueSummary?: string;
}): Promise<FirebaseLogRecord> {
  const nowIso = new Date().toISOString();
  const logRecord: FirebaseLogRecord = {
    id: `log-sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: nowIso,
    category: 'SECURITY',
    type: params.type,
    badgeLabel: params.badgeLabel || '🚨 SECURITY ALERT',
    headline: params.headline,
    subtitle: params.subtitle,
    actor: params.actor || 'System Security',
    refId: '#SECURITY',
    valueSummary: params.valueSummary || params.subtitle,
    severity: params.severity || 'danger',
    firebaseSynced: true,
    deviceLabel: params.deviceLabel || 'Security Governance',
  };
  await pushSystemLogToFirebase(logRecord);
  return logRecord;
}

