import { formatInr } from '../data/catalog';
import {
  RGB_CHROMA_THEME_VALUE,
  SPECTRUM_THEME_VALUE,
  THEME_PRESETS,
  resolveCatalogWithCms,
  type StudioCmsConfig,
  type StudioSiteCopy,
} from './studioCms';

import {
  clearAllSystemLogsInFirebase,
  clearOrderAlertSeen,
  deleteSystemLogInFirebase,
  firebaseRecordToPastOrder,
  markOrderAlertSeen,
  patchOrderInFirebase,
  pushSystemLogToFirebase,
  type FirebaseLogRecord,
  type FirebaseOrderRecord,
} from './firebaseSync';
import {
  applyLifecycleMutation,
  createInitialTrackingMeta,
  emitOrderDecisionPopup,
  normalizeOrderLifecycle,
  type OrderLifecycleStage,
  type OrderTimelineMeta,
  type OrderWorkflowAction,
  type PastOrder,
} from './orderTracking';

export const AUDIT_LOGS_STORAGE_KEY = 'nix_network_audit_logs_v1';
export const PAST_ORDERS_SYNC_STORAGE_KEY = 'nix_network_past_orders';
export const PAST_ORDERS_UPDATED_EVENT = 'nix-past-orders-updated';
export const MAX_AUDIT_LOGS = 500;
const AUDIT_CHANGE_EVENT = 'nix-audit-logs-updated';

export type AuditCategory = 'ORDER' | 'CATALOG' | 'THEME_COPY' | 'SECURITY';
export type OrderWorkflowStatus =
  | OrderLifecycleStage
  | 'Order Logged'
  | 'In Production'
  | 'Delivered'
  | 'Pending'
  | 'In Progress'
  | 'Completed';

export type CanonicalOrderStatus = 'Order Logged' | 'In Production' | 'Delivered';

export function normalizeOrderStatus(status?: string): CanonicalOrderStatus {
  const lc = normalizeOrderLifecycle(status);
  if (lc === 'Claimed' || lc === 'In Production') return 'In Production';
  if (lc === 'Delivered') return 'Delivered';
  return 'Order Logged';
}

export type AuditEventType =
  | 'ORDER_CREATED'
  | 'ORDER_SEEN'
  | 'ORDER_CLAIMED'
  | 'ORDER_APPROVED'
  | 'ORDER_REJECTED'
  | 'ORDER_DELIVERED'
  | 'ORDER_RESET'
  | 'ORDER_DELETED'
  | 'WEBHOOK_SYNC'
  | 'ADMIN_UNLOCK'
  | 'PIN_FAILED'
  | 'OTP_SENT'
  | 'PIN_CHANGED'
  | 'ITEM_CREATED'
  | 'ITEM_UPDATED'
  | 'ITEM_DELETED'
  | 'SECTIONS_UPDATED'
  | 'COPY_UPDATED'
  | 'THEME_CHANGED'
  | 'CONFIG_IMPORTED'
  | 'FACTORY_RESET';

export interface AuditDiffRow {
  field: string;
  before: string;
  after: string;
}

export interface AuditOrderItem {
  title: string;
  category: string;
  quantity: number;
  amountLabel: string;
}

export interface AuditOrderDetails {
  orderRef: string;
  orderId: string;
  clientName: string;
  discordHandle: string;
  contact: string;
  totalLabel: string;
  budgetLabel: string;
  notes: string;
  channels: string[];
  items: AuditOrderItem[];
}

export interface AuditDeviceInfo {
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  browser: string;
  screenSize: string;
  timezone: string;
}

export interface AuditLogEntry {
  id: string;
  timestampIso: string;
  category: AuditCategory;
  type: AuditEventType;
  headline: string;
  subtitle: string;
  actor: string;
  severity?: 'normal' | 'warning' | 'danger';
  orderStatus?: OrderWorkflowStatus;
  tracking?: OrderTimelineMeta;
  archived?: boolean;
  diffs?: AuditDiffRow[];
  order?: AuditOrderDetails;
  metadata?: Record<string, string | number | boolean>;
  deviceInfo: AuditDeviceInfo;
}

export type NewAuditLogInput = Omit<AuditLogEntry, 'id' | 'timestampIso' | 'deviceInfo'> & {
  timestampIso?: string;
};

function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
  return 'Web Browser';
}

function captureDeviceInfo(): AuditDeviceInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceType: 'Desktop',
      browser: 'Unknown',
      screenSize: 'Unknown',
      timezone: 'UTC',
    };
  }
  const ua = navigator.userAgent || '';
  const width = window.innerWidth || window.screen?.width || 0;
  let deviceType: 'Mobile' | 'Tablet' | 'Desktop' = 'Desktop';
  if (/iPad|Tablet/i.test(ua) || (width >= 640 && width < 1024 && /Android/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobi|iPhone|iPod|Android/i.test(ua) || (width > 0 && width < 640)) {
    deviceType = 'Mobile';
  }

  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timezone = 'UTC';
  }

  const screenW = window.screen?.width || window.innerWidth || 0;
  const screenH = window.screen?.height || window.innerHeight || 0;

  return {
    deviceType,
    browser: detectBrowser(ua),
    screenSize: screenW && screenH ? `${screenW}×${screenH}` : 'Unknown',
    timezone,
  };
}

function emitAuditUpdate() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUDIT_CHANGE_EVENT));
  }
}

export function loadAuditLogs(): AuditLogEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_AUDIT_LOGS) as AuditLogEntry[];
  } catch {
    return [];
  }
}

function saveAuditLogs(logs: AuditLogEntry[]): void {
  try {
    localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, MAX_AUDIT_LOGS)));
  } catch {
    // Ignore storage quota errors safely
  }
  emitAuditUpdate();
}

function resolveBadgeLabelForAudit(entry: AuditLogEntry): string {
  switch (entry.type) {
    case 'ORDER_CREATED':
      return '🧾 ORDER PLACED';
    case 'ORDER_SEEN':
      return '👁️ SEEN';
    case 'ORDER_CLAIMED':
      return '✅ CLAIMED';
    case 'ORDER_APPROVED':
      return '🚀 APPROVED';
    case 'ORDER_REJECTED':
      return '❌ REJECTED';
    case 'ORDER_DELIVERED':
      return '📦 DELIVERED';
    case 'ORDER_RESET':
      return '🔄 RESET REVIEW';
    case 'ORDER_DELETED':
      return '🗑️ ORDER DELETED';
    case 'ADMIN_UNLOCK':
    case 'PIN_FAILED':
    case 'OTP_SENT':
    case 'PIN_CHANGED':
      return '🔐 OWNER ACCESS';
    case 'WEBHOOK_SYNC':
    case 'COPY_UPDATED':
    case 'THEME_CHANGED':
    case 'ITEM_CREATED':
    case 'ITEM_UPDATED':
    case 'ITEM_DELETED':
    case 'SECTIONS_UPDATED':
    case 'CONFIG_IMPORTED':
    case 'FACTORY_RESET':
    default:
      return '📡 WEBHOOK / SYNC';
  }
}

export function auditEntryToFirebaseLog(entry: AuditLogEntry): FirebaseLogRecord {
  const category: FirebaseLogRecord['category'] =
    entry.type === 'ORDER_SEEN' ||
    entry.type === 'ORDER_CLAIMED' ||
    entry.type === 'ORDER_APPROVED' ||
    entry.type === 'ORDER_REJECTED' ||
    entry.type === 'ORDER_DELIVERED' ||
    entry.type === 'ORDER_RESET'
      ? 'DECISION'
      : entry.category === 'ORDER'
      ? 'ORDER'
      : entry.category === 'SECURITY'
      ? 'SECURITY'
      : entry.category === 'CATALOG'
      ? 'CATALOG'
      : entry.category === 'THEME_COPY'
      ? 'THEME_COPY'
      : 'SYSTEM';

  const rawRef = entry.order?.orderRef || entry.id.slice(0, 14).toUpperCase();
  const refId = rawRef.startsWith('#') ? rawRef : `#${rawRef}`;
  const itemCount = entry.order
    ? entry.order.items.reduce((sum, it) => sum + Math.max(1, it.quantity || 1), 0)
    : 0;
  const valueSummary = entry.order
    ? `${itemCount} ${itemCount === 1 ? 'service' : 'services'} • ${entry.order.totalLabel}`
    : entry.diffs && entry.diffs.length > 0
    ? entry.diffs
        .slice(0, 2)
        .map((d) => `${d.field}: ${d.after}`)
        .join(' | ')
    : entry.subtitle || entry.headline;

  return {
    id: entry.id,
    timestampIso: entry.timestampIso,
    category,
    type: entry.type,
    badgeLabel: resolveBadgeLabelForAudit(entry),
    headline: entry.headline,
    subtitle: entry.subtitle,
    actor: entry.actor || 'System',
    refId,
    discordHandle: entry.order?.discordHandle,
    contact: entry.order?.contact,
    valueSummary,
    severity: entry.severity,
    firebaseSynced: true,
    deviceLabel: `${entry.deviceInfo.deviceType} • ${entry.deviceInfo.browser}`,
  };
}

export function appendAuditLog(input: NewAuditLogInput): AuditLogEntry {
  const timestampIso = input.timestampIso ?? new Date().toISOString();
  const isOrder = input.category === 'ORDER';
  const entry: AuditLogEntry = {
    ...input,
    orderStatus: isOrder
      ? normalizeOrderLifecycle(input.orderStatus)
      : undefined,
    tracking: isOrder
      ? input.tracking ?? createInitialTrackingMeta(timestampIso)
      : undefined,
    id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestampIso,
    deviceInfo: captureDeviceInfo(),
  };

  const existing = loadAuditLogs();
  saveAuditLogs([entry, ...existing]);
  void pushSystemLogToFirebase(auditEntryToFirebaseLog(entry));
  return entry;
}

function syncOrderLifecycleToPastOrders(
  orderRef: string,
  orderId: string,
  payload: {
    legacyStatus: string;
    lifecycle: OrderLifecycleStage;
    tracking: OrderTimelineMeta;
  }
): void {
  try {
    const raw = localStorage.getItem(PAST_ORDERS_SYNC_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    let changed = false;
    const next = parsed.map((o: PastOrder) => {
      if (o && o.orderRef === orderRef && o.orderId === orderId) {
        changed = true;
        return {
          ...o,
          status: payload.legacyStatus,
          lifecycle: payload.lifecycle,
          tracking: payload.tracking,
        };
      }
      return o;
    });
    if (changed) {
      localStorage.setItem(PAST_ORDERS_SYNC_STORAGE_KEY, JSON.stringify(next));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PAST_ORDERS_UPDATED_EVENT));
      }
    }
  } catch {
    // Ignore storage sync issues
  }
}

export function updateOrderAuditLifecycle(
  id: string,
  action: OrderWorkflowAction,
  options?: {
    reason?: string;
    reviewNote?: string;
    nextSteps?: string;
  }
): void {
  const existing = loadAuditLogs();
  let matchedResult: {
    entry: AuditLogEntry;
    lifecycle: OrderLifecycleStage;
    legacyStatus: string;
    tracking: OrderTimelineMeta;
    decisionPopup: 'claimed' | 'rejected' | null;
  } | null = null;

  const next = existing.map((entry) => {
    if (entry.id !== id) return entry;
    const prevLifecycle = normalizeOrderLifecycle(entry.orderStatus);
    const prevTracking =
      entry.tracking ?? createInitialTrackingMeta(entry.timestampIso);
    const mutation = applyLifecycleMutation(
      prevLifecycle,
      prevTracking,
      action,
      options
    );
    const updatedEntry: AuditLogEntry = {
      ...entry,
      orderStatus: mutation.lifecycle,
      tracking: mutation.tracking,
    };
    matchedResult = {
      entry: updatedEntry,
      ...mutation,
    };
    return updatedEntry;
  });

  saveAuditLogs(next);

  if (matchedResult) {
    const res = matchedResult as {
      entry: AuditLogEntry;
      lifecycle: OrderLifecycleStage;
      legacyStatus: string;
      tracking: OrderTimelineMeta;
      decisionPopup: 'claimed' | 'rejected' | null;
    };
    if (res.entry.order) {
      syncOrderLifecycleToPastOrders(res.entry.order.orderRef, res.entry.order.orderId, {
        legacyStatus: res.legacyStatus,
        lifecycle: res.lifecycle,
        tracking: res.tracking,
      });

      const nowIso = new Date().toISOString();
      if (action === 'mark_seen') {
        void patchOrderInFirebase(res.entry.order.orderRef, {
          seenAt: res.tracking.seenAt || nowIso,
          updatedAt: nowIso,
        });
      } else if (action === 'claim') {
        markOrderAlertSeen(res.entry.order.orderRef, 'claimed');
        void patchOrderInFirebase(res.entry.order.orderRef, {
          status: 'claimed',
          seenAt: res.tracking.seenAt || nowIso,
          claimedAt: res.tracking.claimedAt || nowIso,
          deliveryStatus: 'processing',
          rejectionReason: '',
          rejectionHow: '',
          rejectionNextSteps: '',
          rejectedAt: null,
          updatedAt: nowIso,
        });
      } else if (action === 'approve_start') {
        markOrderAlertSeen(res.entry.order.orderRef, 'claimed');
        void patchOrderInFirebase(res.entry.order.orderRef, {
          status: 'approved',
          deliveryStatus: 'in_production',
          seenAt: res.tracking.seenAt || nowIso,
          claimedAt: res.tracking.claimedAt || nowIso,
          rejectionReason: '',
          rejectionHow: '',
          rejectionNextSteps: '',
          rejectedAt: null,
          updatedAt: nowIso,
        });
      } else if (action === 'reject') {
        markOrderAlertSeen(res.entry.order.orderRef, 'rejected');
        void patchOrderInFirebase(res.entry.order.orderRef, {
          status: 'rejected',
          seenAt: res.tracking.seenAt || nowIso,
          rejectionReason: res.tracking.rejection?.reason ?? '',
          rejectionHow: res.tracking.rejection?.reviewNote ?? '',
          rejectionNextSteps: res.tracking.rejection?.nextSteps ?? '',
          rejectedAt: res.tracking.rejectedAt || nowIso,
          deliveryStatus: 'halted',
          claimedAt: null,
          deliveredAt: null,
          updatedAt: nowIso,
        });
      } else if (action === 'deliver') {
        void patchOrderInFirebase(res.entry.order.orderRef, {
          status: 'claimed',
          deliveryStatus: 'delivered',
          deliveredAt: res.tracking.deliveredAt || nowIso,
          seenAt: res.tracking.seenAt || nowIso,
          claimedAt: res.tracking.claimedAt || nowIso,
          updatedAt: nowIso,
        });
      } else if (action === 'reset_review') {
        clearOrderAlertSeen(res.entry.order.orderRef);
        void patchOrderInFirebase(res.entry.order.orderRef, {
          status: 'reviewing',
          deliveryStatus: 'processing',
          claimedAt: null,
          rejectedAt: null,
          deliveredAt: null,
          rejectionReason: '',
          rejectionHow: '',
          rejectionNextSteps: '',
          updatedAt: nowIso,
        });
      }

      if (res.decisionPopup) {
        const totalCount = res.entry.order.items.reduce(
          (sum, it) => sum + (it.quantity || 1),
          0
        );
        emitOrderDecisionPopup({
          orderRef: res.entry.order.orderRef,
          orderId: res.entry.order.orderId,
          clientName: res.entry.order.clientName,
          decision: res.decisionPopup,
          rejection: res.tracking.rejection,
          estimatedTotal: res.entry.order.totalLabel,
          itemCount: totalCount,
          timestampIso: nowIso,
        });
      }
    }
  }
}

export function updateAuditLogStatus(id: string, status: OrderWorkflowStatus): void {
  const lifecycle = normalizeOrderLifecycle(status);
  if (lifecycle === 'Claimed' || lifecycle === 'In Production') {
    updateOrderAuditLifecycle(id, 'claim');
    return;
  }
  if (lifecycle === 'Delivered') {
    updateOrderAuditLifecycle(id, 'deliver');
    return;
  }
  if (lifecycle === 'Rejected') {
    updateOrderAuditLifecycle(id, 'reject');
    return;
  }
  if (lifecycle === 'Seen') {
    updateOrderAuditLifecycle(id, 'mark_seen');
    return;
  }
  updateOrderAuditLifecycle(id, 'reset_review');
}

export function deleteAuditLogById(id: string): void {
  const existing = loadAuditLogs();
  void deleteSystemLogInFirebase(id);
  saveAuditLogs(existing.filter((entry) => entry.id !== id));
}

export function deleteAuditLogsByIds(ids: string[]): void {
  const idSet = new Set(ids);
  const existing = loadAuditLogs();
  for (const id of idSet) {
    void deleteSystemLogInFirebase(id);
  }
  saveAuditLogs(existing.filter((entry) => !idSet.has(entry.id)));
}

export function toggleArchiveAuditLog(id: string): void {
  const existing = loadAuditLogs();
  const next = existing.map((entry) =>
    entry.id === id ? { ...entry, archived: !entry.archived } : entry
  );
  saveAuditLogs(next);
}

export function clearAuditLogs(): void {
  void clearAllSystemLogsInFirebase();
  try {
    localStorage.removeItem(AUDIT_LOGS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  emitAuditUpdate();
}

/**
 * Merges live Firebase RTDB orders into Owner Studio Activity Logs so cross-device
 * orders appear in real time while preserving local CMS/security/device logs.
 */
export function mergeFirebaseOrdersIntoAuditLogs(
  records: FirebaseOrderRecord[]
): void {
  const existing = loadAuditLogs();
  const byOrderRef = new Map<string, AuditLogEntry>();
  for (const entry of existing) {
    if (entry.category === 'ORDER' && entry.order?.orderRef) {
      byOrderRef.set(entry.order.orderRef, entry);
    }
  }

  let changed = false;
  const updatedLogs = [...existing];

  for (const rec of records) {
    if (!rec.orderRef) continue;

    const mappedOrder = firebaseRecordToPastOrder(rec);
    const nextLifecycle = mappedOrder.lifecycle ?? 'Order Placed';
    const nextTracking = mappedOrder.tracking ?? createInitialTrackingMeta(rec.createdAt);
    const activeChannels: string[] = [];
    if (rec.channels.discord !== 'Failed') activeChannels.push('Discord');
    if (rec.channels.telegram !== 'Failed') activeChannels.push('Telegram');
    if (rec.channels.gmail !== 'Failed') activeChannels.push('Gmail');

    const localEntry = byOrderRef.get(rec.orderRef);
    if (localEntry) {
      const idx = updatedLogs.findIndex((e) => e.id === localEntry.id);
      if (idx !== -1) {
        const curStatus = normalizeOrderLifecycle(localEntry.orderStatus);
        if (
          curStatus !== nextLifecycle ||
          localEntry.tracking?.seenAt !== nextTracking.seenAt ||
          localEntry.tracking?.claimedAt !== nextTracking.claimedAt ||
          localEntry.tracking?.rejectedAt !== nextTracking.rejectedAt ||
          localEntry.tracking?.deliveredAt !== nextTracking.deliveredAt ||
          localEntry.tracking?.rejection?.reason !== nextTracking.rejection?.reason
        ) {
          updatedLogs[idx] = {
            ...localEntry,
            orderStatus: nextLifecycle,
            tracking: nextTracking,
            order: localEntry.order
              ? {
                  ...localEntry.order,
                  channels:
                    activeChannels.length > 0 ? activeChannels : localEntry.order.channels,
                }
              : undefined,
          };
          changed = true;
        }
      }
    } else {
      const isFreeClaim =
        rec.total.toUpperCase().includes('FREE') || rec.total === '₹0';
      const newEntry: AuditLogEntry = {
        id: `fb-order-${rec.orderRef}`,
        timestampIso: rec.createdAt,
        category: 'ORDER',
        type: 'ORDER_CREATED',
        headline: `${isFreeClaim ? 'Free Drop Claimed' : 'New Order Placed'} • ${rec.orderRef}`,
        subtitle: `Client: ${rec.clientName} (${rec.discordHandle}) • Total: ${rec.total}`,
        actor: rec.clientName,
        orderStatus: nextLifecycle,
        tracking: nextTracking,
        order: {
          orderRef: rec.orderRef,
          orderId: rec.orderId,
          clientName: rec.clientName,
          discordHandle: rec.discordHandle,
          contact: rec.contact || rec.discordHandle,
          totalLabel: rec.total,
          budgetLabel: rec.yourBudget || 'Matches Estimate',
          notes: rec.notes || '',
          channels: activeChannels.length > 0 ? activeChannels : ['Discord', 'Telegram', 'Gmail'],
          items: rec.items.map((item) => ({
            title: item.title,
            category: item.category,
            quantity: item.quantity,
            amountLabel: item.amountLabel,
          })),
        },
        deviceInfo: {
          deviceType: 'Mobile',
          browser: 'Cloud Sync',
          screenSize: 'Cross-Device',
          timezone: 'Live RTDB',
        },
      };
      updatedLogs.push(newEntry);
      changed = true;
    }
  }

  if (changed) {
    updatedLogs.sort(
      (a, b) => new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime()
    );
    saveAuditLogs(updatedLogs);
  }
}

export function subscribeAuditLogs(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handleStorage = (e: StorageEvent) => {
    if (e.key === AUDIT_LOGS_STORAGE_KEY) listener();
  };
  window.addEventListener(AUDIT_CHANGE_EVENT, listener);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(AUDIT_CHANGE_EVENT, listener);
    window.removeEventListener('storage', handleStorage);
  };
}

export function exportAuditLogsJson(logs: AuditLogEntry[]): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'Nix Network Owner Studio — Activity & Audit Logs',
    totalEntries: logs.length,
    logs,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `nix-network-audit-logs-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatOrderSummaryText(entry: AuditLogEntry): string {
  const o = entry.order;
  if (!o) return `${entry.headline}\n${entry.subtitle}`;
  const itemsText = o.items
    .map((item) => `• ${item.title} (${item.category}) ×${item.quantity} — ${item.amountLabel}`)
    .join('\n');
  return [
    `Nix Network Order — ${o.orderRef} (${o.orderId})`,
    `Status: ${normalizeOrderStatus(entry.orderStatus)}`,
    `Date: ${formatAuditTimestamp(entry.timestampIso)}`,
    `Client: ${o.clientName} (${o.discordHandle})`,
    `Contact: ${o.contact}`,
    `Total: ${o.totalLabel} | Budget: ${o.budgetLabel}`,
    '',
    'Items:',
    itemsText,
    o.notes ? `\nNotes: ${o.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatAuditTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const dateStr = d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${dateStr} • ${timeStr}`;
  } catch {
    return d.toISOString();
  }
}

function summarizeImageValue(value?: string): string {
  const v = (value ?? '').trim();
  if (!v) return 'None';
  if (v.startsWith('data:image/svg')) return 'Preset Artwork';
  if (v.startsWith('data:')) return 'Uploaded Image';
  return v.length > 48 ? `${v.slice(0, 45)}…` : v;
}

function describeThemeValue(value: string): string {
  const clean = (value || '#00ff88').toLowerCase();
  if (clean === RGB_CHROMA_THEME_VALUE) return 'RGB Chroma Cycle';
  if (clean === SPECTRUM_THEME_VALUE) return 'Vibrant Spectrum Mode';
  const preset = THEME_PRESETS.find((p) => p.hex.toLowerCase() === clean);
  return preset ? `${preset.name} (${preset.hex.toUpperCase()})` : value.toUpperCase();
}

const COPY_FIELD_LABELS: Record<keyof StudioSiteCopy, string> = {
  brandName: 'Brand Name',
  navbarTagline: 'Navbar Tagline',
  logoUrl: 'Brand Logo',
  searchPlaceholder: 'Search Placeholder',
  announcementEnabled: 'Announcement Bar',
  announcementText: 'Announcement Text',
  heroHeadline: 'Hero Headline',
  heroSubtitle: 'Hero Subtitle',
  heroCardSubtitle: 'Hero Showcase Card Subtitle',
  ctaStoreLabel: 'Store CTA Button',
  ctaDiscordLabel: 'Discord CTA Button',
  ctaServicesLabel: 'Primary CTA Button',
  catalogHeadline: 'Catalog Heading',
  catalogSubtitle: 'Catalog Subtitle',
  addToCartLabel: 'Add to Cart Label',
  viewDetailsLabel: 'View Details Label',
  requestAccessLabel: 'Request Access Label',
  checkoutNowLabel: 'Checkout Button Label',
  cartTitle: 'Cart Drawer Title',
  checkoutHeading: 'Checkout Heading',
  deliveryInstructions: 'Delivery Instructions',
  directDiscordUrl: 'Direct Discord Chat URL',
  discordInviteUrl: 'Order & Client Desk Discord Link',
  orderConfirmedTitle: 'Confirmation Title',
  orderConfirmedMessage: 'Confirmation Message',
  orderReviewTitle: 'Order Review Status Title',
  orderReviewSubtitle: 'Order Review Status Subtext',
  orderTimerHours: 'Delivery Timer Window (Hours)',
  orderTimerMode: 'Delivery Timer Mode',
  pastOrdersTitle: 'Past Orders Title',
  pastOrdersSubtitle: 'Past Orders Subtitle',
  pastOrdersDiscordTitle: 'Client Desk Banner Title',
  pastOrdersDiscordSubtitle: 'Client Desk Banner Subtitle',
  pastOrdersDiscordCta: 'Client Desk CTA Label',
  footerBio: 'Footer Bio',
  socialDiscordUrl: 'Discord Link',
  socialYoutubeUrl: 'YouTube Link',
  socialInstagramUrl: 'Instagram Link',
  socialEmail: 'Contact Email',
  copyrightText: 'Copyright Text',
};

interface FlatCmsItem {
  key: string;
  title: string;
  category: string;
  sectionId: string;
  summary: string;
  turnaround: string;
  badge: string;
  price: number;
  mrp?: number;
  image?: string;
  hidden: boolean;
  featured: boolean;
}

function flattenResolvedItems(config: StudioCmsConfig): Map<string, FlatCmsItem> {
  const resolved = resolveCatalogWithCms(config);
  const map = new Map<string, FlatCmsItem>();

  for (const item of [...resolved.allItems, ...resolved.allCommunityDrops]) {
    map.set(item.id, {
      key: item.id,
      title: item.title,
      category: item.category,
      sectionId: item.sectionId,
      summary: item.summary,
      turnaround: item.turnaround ?? '',
      badge: item.badge ?? '',
      price: item.price,
      mrp: item.mrp,
      image: item.image,
      hidden: Boolean(item.hidden),
      featured: Boolean(item.featured),
    });
  }
  for (const mood of resolved.allBgmMoods) {
    const key = `bgm:${mood.id}`;
    map.set(key, {
      key,
      title: mood.label,
      category: mood.useCase,
      sectionId: 'bgm',
      summary: mood.description,
      turnaround: '',
      badge: '',
      price: mood.price,
      mrp: mood.mrp,
      image: mood.image,
      hidden: Boolean(mood.hidden),
      featured: Boolean(mood.featured),
    });
  }

  return map;
}

export function diffCmsConfigs(
  prev: StudioCmsConfig,
  next: StudioCmsConfig
): NewAuditLogInput[] {
  const events: NewAuditLogInput[] = [];

  // 1. Theme accent & styling settings
  const themeDiffs: AuditDiffRow[] = [];
  if (prev.accentColor.toLowerCase() !== next.accentColor.toLowerCase()) {
    themeDiffs.push({
      field: 'Accent Color',
      before: describeThemeValue(prev.accentColor),
      after: describeThemeValue(next.accentColor),
    });
  }
  if ((prev.themeSettings.rgbCycleSpeed ?? 'normal') !== (next.themeSettings.rgbCycleSpeed ?? 'normal')) {
    themeDiffs.push({
      field: 'RGB Cycle Speed',
      before: prev.themeSettings.rgbCycleSpeed ?? 'normal',
      after: next.themeSettings.rgbCycleSpeed ?? 'normal',
    });
  }
  if (prev.themeSettings.surfaceTone !== next.themeSettings.surfaceTone) {
    themeDiffs.push({
      field: 'Surface Tone',
      before: prev.themeSettings.surfaceTone,
      after: next.themeSettings.surfaceTone,
    });
  }
  if (prev.themeSettings.borderContrast !== next.themeSettings.borderContrast) {
    themeDiffs.push({
      field: 'Border Contrast',
      before: prev.themeSettings.borderContrast,
      after: next.themeSettings.borderContrast,
    });
  }
  if (prev.themeSettings.badgeStyle !== next.themeSettings.badgeStyle) {
    themeDiffs.push({
      field: 'Badge Style',
      before: prev.themeSettings.badgeStyle,
      after: next.themeSettings.badgeStyle,
    });
  }
  if (prev.themeSettings.fontStyle !== next.themeSettings.fontStyle) {
    themeDiffs.push({
      field: 'Typography',
      before: prev.themeSettings.fontStyle,
      after: next.themeSettings.fontStyle,
    });
  }
  if (prev.themeSettings.cardRadius !== next.themeSettings.cardRadius) {
    themeDiffs.push({
      field: 'Card Corners',
      before: prev.themeSettings.cardRadius,
      after: next.themeSettings.cardRadius,
    });
  }
  if (prev.themeSettings.gridDensity !== next.themeSettings.gridDensity) {
    themeDiffs.push({
      field: 'Grid Density',
      before: prev.themeSettings.gridDensity,
      after: next.themeSettings.gridDensity,
    });
  }
  if (themeDiffs.length > 0) {
    events.push({
      category: 'THEME_COPY',
      type: 'THEME_CHANGED',
      headline:
        themeDiffs.length === 1
          ? `Theme Updated • ${themeDiffs[0].after}`
          : `Theme Styling Updated • ${themeDiffs.length} settings`,
      subtitle: `Owner (Admin) • ${themeDiffs.map((d) => d.field).slice(0, 3).join(', ')}`,
      actor: 'Owner (Admin)',
      diffs: themeDiffs,
    });
  }

  // 2. Navigation sections & filter pills
  if (JSON.stringify(prev.sections) !== JSON.stringify(next.sections)) {
    const prevSecSummary = prev.sections
      .map((s) => `${s.label}${s.hidden ? ' (Hidden)' : ''} [${s.filters.length}]`)
      .join(', ');
    const nextSecSummary = next.sections
      .map((s) => `${s.label}${s.hidden ? ' (Hidden)' : ''} [${s.filters.length}]`)
      .join(', ');
    events.push({
      category: 'CATALOG',
      type: 'SECTIONS_UPDATED',
      headline: 'Navigation & Sections Updated',
      subtitle: `Owner (Admin) • ${next.sections.length} main sections configured`,
      actor: 'Owner (Admin)',
      diffs: [
        {
          field: 'Sections & Filters',
          before: prevSecSummary || 'None',
          after: nextSecSummary || 'None',
        },
      ],
    });
  }

  // 3. Site copy & button labels
  const copyDiffs: AuditDiffRow[] = [];
  if (prev.firebaseDbUrl !== next.firebaseDbUrl) {
    copyDiffs.push({
      field: 'Firebase RTDB Endpoint',
      before: prev.firebaseDbUrl || 'Default',
      after: next.firebaseDbUrl || 'Default',
    });
  }
  (Object.keys(COPY_FIELD_LABELS) as (keyof StudioSiteCopy)[]).forEach((field) => {
    const beforeVal = prev.siteCopy[field];
    const afterVal = next.siteCopy[field];
    if (beforeVal !== afterVal) {
      copyDiffs.push({
        field: COPY_FIELD_LABELS[field],
        before:
          typeof beforeVal === 'boolean'
            ? beforeVal
              ? 'Enabled'
              : 'Disabled'
            : typeof beforeVal === 'number'
            ? `${beforeVal}h`
            : field === 'logoUrl'
            ? summarizeImageValue(String(beforeVal ?? ''))
            : beforeVal || 'Empty',
        after:
          typeof afterVal === 'boolean'
            ? afterVal
              ? 'Enabled'
              : 'Disabled'
            : typeof afterVal === 'number'
            ? `${afterVal}h`
            : field === 'logoUrl'
            ? summarizeImageValue(String(afterVal ?? ''))
            : afterVal || 'Empty',
      });
    }
  });
  if (copyDiffs.length > 0) {
    events.push({
      category: 'THEME_COPY',
      type: 'COPY_UPDATED',
      headline:
        copyDiffs.length === 1
          ? `Copy Updated • ${copyDiffs[0].field}`
          : `Site Copy Updated • ${copyDiffs.length} fields`,
      subtitle: `Owner (Admin) • ${copyDiffs.map((d) => d.field).slice(0, 3).join(', ')}`,
      actor: 'Owner (Admin)',
      diffs: copyDiffs,
    });
  }

  // 4. Created / Deleted custom items
  const prevCustomIds = new Set(prev.customItems.map((i) => i.id));
  const nextCustomIds = new Set(next.customItems.map((i) => i.id));

  for (const created of next.customItems) {
    if (!prevCustomIds.has(created.id)) {
      const diffs: AuditDiffRow[] = [
        { field: 'Title', before: '—', after: created.title },
        { field: 'Category', before: '—', after: created.category },
        { field: 'Price', before: '—', after: formatInr(created.price) },
      ];
      if (created.mrp && created.mrp > 0) {
        diffs.push({ field: 'MRP', before: '—', after: formatInr(created.mrp) });
      }
      if (created.image) {
        diffs.push({ field: 'Thumbnail', before: 'None', after: summarizeImageValue(created.image) });
      }
      events.push({
        category: 'CATALOG',
        type: 'ITEM_CREATED',
        headline: `New Item Added • ${created.title}`,
        subtitle: `Owner (Admin) • ${created.category} • ${formatInr(created.price)}`,
        actor: 'Owner (Admin)',
        diffs,
      });
    }
  }

  for (const deleted of prev.customItems) {
    if (!nextCustomIds.has(deleted.id)) {
      events.push({
        category: 'CATALOG',
        type: 'ITEM_DELETED',
        headline: `Item Deleted • ${deleted.title}`,
        subtitle: `Owner (Admin) • Removed from ${deleted.category}`,
        actor: 'Owner (Admin)',
        severity: 'warning',
        diffs: [
          { field: 'Title', before: deleted.title, after: 'Deleted' },
          { field: 'Price', before: formatInr(deleted.price), after: 'Removed' },
        ],
      });
    }
  }

  // 5. Updated existing items
  const prevItems = flattenResolvedItems(prev);
  const nextItems = flattenResolvedItems(next);

  for (const [key, afterItem] of nextItems.entries()) {
    const beforeItem = prevItems.get(key);
    if (!beforeItem) continue;

    const diffs: AuditDiffRow[] = [];
    if (beforeItem.title !== afterItem.title) {
      diffs.push({ field: 'Title', before: beforeItem.title, after: afterItem.title });
    }
    if (beforeItem.sectionId !== afterItem.sectionId) {
      diffs.push({ field: 'Main Section', before: beforeItem.sectionId, after: afterItem.sectionId });
    }
    if (beforeItem.category !== afterItem.category) {
      diffs.push({ field: 'Category', before: beforeItem.category, after: afterItem.category });
    }
    if (beforeItem.summary !== afterItem.summary) {
      diffs.push({ field: 'Description', before: beforeItem.summary, after: afterItem.summary });
    }
    if (beforeItem.turnaround !== afterItem.turnaround) {
      diffs.push({
        field: 'Delivery Time',
        before: beforeItem.turnaround || 'None',
        after: afterItem.turnaround || 'Removed',
      });
    }
    if (beforeItem.badge !== afterItem.badge) {
      diffs.push({
        field: 'Badge',
        before: beforeItem.badge || 'None',
        after: afterItem.badge || 'None',
      });
    }
    if (beforeItem.price !== afterItem.price) {
      diffs.push({
        field: 'Price',
        before: formatInr(beforeItem.price),
        after: formatInr(afterItem.price),
      });
    }
    const prevMrp = beforeItem.mrp ?? 0;
    const nextMrp = afterItem.mrp ?? 0;
    if (prevMrp !== nextMrp) {
      diffs.push({
        field: 'MRP',
        before: prevMrp > 0 ? formatInr(prevMrp) : 'None',
        after: nextMrp > 0 ? formatInr(nextMrp) : 'Removed',
      });
    }
    if ((beforeItem.image ?? '') !== (afterItem.image ?? '')) {
      diffs.push({
        field: 'Thumbnail',
        before: summarizeImageValue(beforeItem.image),
        after: summarizeImageValue(afterItem.image),
      });
    }
    if (beforeItem.hidden !== afterItem.hidden) {
      diffs.push({
        field: 'Visibility',
        before: beforeItem.hidden ? 'Hidden' : 'Visible',
        after: afterItem.hidden ? 'Hidden' : 'Visible',
      });
    }
    if (beforeItem.featured !== afterItem.featured) {
      diffs.push({
        field: 'Featured',
        before: beforeItem.featured ? 'Yes' : 'No',
        after: afterItem.featured ? 'Yes' : 'No',
      });
    }

    if (diffs.length > 0) {
      const priceDiff = diffs.find((d) => d.field === 'Price');
      const titleDiff = diffs.find((d) => d.field === 'Title');
      const primaryLabel = priceDiff
        ? 'Price Updated'
        : titleDiff
        ? 'Title Updated'
        : diffs.length === 1 && diffs[0].field === 'Thumbnail'
        ? 'Thumbnail Updated'
        : 'Item Updated';

      const summarySnippet = priceDiff
        ? `${priceDiff.before} → ${priceDiff.after}`
        : diffs.length === 1
        ? `${diffs[0].field}: ${diffs[0].before} → ${diffs[0].after}`
        : `${diffs.map((d) => d.field).slice(0, 3).join(', ')} updated`;

      events.push({
        category: 'CATALOG',
        type: 'ITEM_UPDATED',
        headline: `${primaryLabel} • ${afterItem.title}`,
        subtitle: `Owner (Admin) • ${summarySnippet}`,
        actor: 'Owner (Admin)',
        diffs,
      });
    }
  }

  return events;
}
