import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { CONTACT_EMAIL, OFFICIAL_DISCORD_INVITE } from '../data/catalog';
import { DiscordIcon } from './SocialIcons';
import {
  downloadReceiptPng,
  type ReceiptLineItem,
} from '../utils/receiptGenerator';
import { OrderReviewTimerCard } from './OrderReviewTimerCard';
import { CourierOrderTracker } from './CourierOrderTracker';
import {
  PAST_ORDERS_STORAGE_KEY,
  getLifecycleDisplayMeta,
  normalizeOrderLifecycle,
  type PastOrder,
} from '../utils/orderTracking';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

export { PAST_ORDERS_STORAGE_KEY, type PastOrder };
export type PastOrderStatus = 'Order Logged' | 'In Production' | 'Delivered';

export interface PastOrdersCopyOverrides {
  title?: string;
  subtitle?: string;
  discordTitle?: string;
  discordSubtitle?: string;
  discordCta?: string;
  discordInviteUrl?: string;
  directDiscordUrl?: string;
  emailAddress?: string;
  orderReviewTitle?: string;
  orderReviewSubtitle?: string;
  orderTimerHours?: number;
  orderTimerMode?: 'countdown' | 'elapsed';
}

export function getPastOrderKey(order: PastOrder, index?: number): string {
  const base = `${order.orderRef}::${order.orderId}::${order.date}`;
  return typeof index === 'number' ? `${base}::${index}` : base;
}

export function normalizePastOrderStatus(status?: string): PastOrderStatus {
  const lc = normalizeOrderLifecycle(status);
  if (lc === 'Claimed' || lc === 'In Production') return 'In Production';
  if (lc === 'Delivered') return 'Delivered';
  return 'Order Logged';
}

/**
 * Razor-sharp itemized Order / Invoice Receipt icon
 * for the top navbar button and Past Orders drawer header.
 */
export function OrderReceiptIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 4.25C5 3.56 5.56 3 6.25 3H17.75C18.44 3 19 3.56 19 4.25V20.5L16.33 18.85L13.67 20.5L12 19.45L10.33 20.5L7.67 18.85L5 20.5V4.25Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 7.75H15.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M8.5 11.25H13.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M8.5 14.75H11.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="15" cy="14.75" r="0.95" fill="currentColor" />
    </svg>
  );
}

function formatOrderDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} • ${timePart.toUpperCase()}`;
}

interface PastOrdersDrawerProps {
  open: boolean;
  orders: PastOrder[];
  copyOverrides?: PastOrdersCopyOverrides;
  onClose: () => void;
  onDeleteOrder: (orderKey: string) => void;
  onDeleteSelectedOrders: (orderKeys: string[]) => void;
  onClearHistory: () => void;
  onReOrder: (order: PastOrder) => void;
  onBrowseServices: () => void;
}

export function PastOrdersDrawer({
  open,
  orders,
  copyOverrides,
  onClose,
  onDeleteOrder,
  onDeleteSelectedOrders,
  onClearHistory,
  onReOrder,
  onBrowseServices,
}: PastOrdersDrawerProps) {
  const [editMode, setEditMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteSelected, setConfirmDeleteSelected] = useState(false);
  const [exportSelectedDone, setExportSelectedDone] = useState(false);

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const [copiedOrderKey, setCopiedOrderKey] = useState<string | null>(null);
  const [copiedInviteKey, setCopiedInviteKey] = useState<string | null>(null);
  const [expandedTrackerKeys, setExpandedTrackerKeys] = useState<Record<string, boolean>>({});

  const headerTitle = copyOverrides?.title?.trim() || 'Past Orders';
  const headerSubtitle = copyOverrides?.subtitle?.trim() || '';
  const discordBannerTitle =
    copyOverrides?.discordTitle?.trim() || 'Nix Network Client Desk & Community';
  const discordBannerSubtitle =
    copyOverrides?.discordSubtitle?.trim() ||
    'Join our official Discord server for live project updates, asset drops & priority support.';
  const discordBannerCta = copyOverrides?.discordCta?.trim() || 'Join Discord';
  const effectiveDiscordInvite =
    copyOverrides?.discordInviteUrl?.trim() || OFFICIAL_DISCORD_INVITE;
  const effectiveDirectDiscordUrl =
    copyOverrides?.directDiscordUrl?.trim() || effectiveDiscordInvite;
  const effectiveEmailAddress =
    copyOverrides?.emailAddress?.trim() || CONTACT_EMAIL;

  const keyedOrders = useMemo(
    () => orders.map((order, idx) => ({ order, key: getPastOrderKey(order, idx) })),
    [orders]
  );

  // Clean up stale selections if orders are modified externally
  useEffect(() => {
    const valid = new Set(keyedOrders.map((entry) => entry.key));
    setSelectedKeys((prev) => prev.filter((k) => valid.has(k)));
    if (keyedOrders.length === 0) {
      setEditMode(false);
      setConfirmClearAll(false);
      setConfirmDeleteSelected(false);
    }
  }, [keyedOrders]);

  useEffect(() => {
    if (!open) {
      setConfirmClearAll(false);
      setConfirmDeleteSelected(false);
      setEditMode(false);
      setSelectedKeys([]);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const allSelected =
    keyedOrders.length > 0 && selectedKeys.length === keyedOrders.length;

  const toggleSelectKey = (key: string) => {
    setConfirmDeleteSelected(false);
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const toggleSelectAll = () => {
    setConfirmDeleteSelected(false);
    if (allSelected) {
      setSelectedKeys([]);
    } else {
      setSelectedKeys(keyedOrders.map((entry) => entry.key));
    }
  };

  const handleExportSelected = () => {
    if (selectedKeys.length === 0) return;
    const selectedSet = new Set(selectedKeys);
    const chosen = keyedOrders
      .filter((entry) => selectedSet.has(entry.key))
      .map((entry) => entry.order);

    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'Nix Network — Client Order Archive',
      count: chosen.length,
      orders: chosen,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const datePart = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `nix-network-orders-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setExportSelectedDone(true);
    window.setTimeout(() => setExportSelectedDone(false), 1800);
  };

  const handleCopyOrderId = async (order: PastOrder, key: string) => {
    try {
      await navigator.clipboard.writeText(`${order.orderRef} (${order.orderId})`);
      setCopiedOrderKey(key);
      window.setTimeout(
        () => setCopiedOrderKey((prev) => (prev === key ? null : prev)),
        1800
      );
    } catch {
      setCopiedOrderKey(null);
    }
  };

  const handleCopyDiscordInvite = async (key: string) => {
    try {
      await navigator.clipboard.writeText(effectiveDiscordInvite);
      setCopiedInviteKey(key);
      window.setTimeout(
        () => setCopiedInviteKey((prev) => (prev === key ? null : prev)),
        1800
      );
    } catch {
      setCopiedInviteKey(null);
    }
  };

  const handleDownload = async (order: PastOrder, key: string) => {
    if (downloadingKey) return;
    setDownloadingKey(key);
    try {
      const totalCount =
        order.itemCount ??
        order.items.reduce((sum, item) => sum + item.quantity, 0);
      await downloadReceiptPng({
        orderRef: order.orderRef,
        orderId: order.orderId,
        clientName: order.clientName,
        discordTag: order.discordHandle,
        contact: order.contact || order.discordHandle,
        totalLabel: order.estimatedTotal,
        budgetLabel: order.yourBudget,
        items: order.items,
        itemCount: totalCount,
        notes: order.notes,
        timestampIso: order.date,
        discordOk: order.discordOk ?? true,
        emailOk: order.emailOk ?? true,
      });
      setDownloadedKey(key);
      window.setTimeout(() => {
        setDownloadedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setDownloadedKey(null);
    } finally {
      setDownloadingKey(null);
    }
  };

  const { mounted, closing } = useAnimatedPresence(open, 300);

  if (!mounted) return null;

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-50 flex justify-end bg-black/85`}
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
      onClick={onClose}
    >
      <aside
        className={`${
          closing ? 'nix-drawer-slide-out' : 'nix-drawer-slide'
        } flex h-full w-full max-w-[490px] flex-col border-l border-[#18181b] bg-[#040605] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Executive Header Action Bar */}
        <div className="sticky top-0 z-20 border-b border-[#18181b] bg-[#080B0A]/95 px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-[#00E676]/30 bg-[#00E676]/10 text-[#00E676] shrink-0">
                <OrderReceiptIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold tracking-tight text-white truncate">
                    {headerTitle}
                  </h2>
                  {orders.length > 0 && (
                    <span className="inline-flex items-center justify-center rounded-full border border-[#00E676]/30 bg-[#00E676]/10 px-2 py-0.5 font-mono tabular-nums text-[11px] font-bold text-[#00E676] leading-none shrink-0">
                      {orders.length}
                    </span>
                  )}
                </div>
                {headerSubtitle && (
                  <p className="text-[11px] text-[#71717a] truncate">
                    {headerSubtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {orders.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditMode((prev) => !prev);
                      setSelectedKeys([]);
                      setConfirmDeleteSelected(false);
                      setConfirmClearAll(false);
                    }}
                    className={`btn-tactile inline-flex h-8.5 items-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      editMode
                        ? 'border-[#00E676] bg-[#00E676] text-black'
                        : 'border-[#27272a] bg-black text-white hover:border-[#00E676]/50 hover:text-[#00E676]'
                    }`}
                  >
                    {editMode ? 'Done' : 'Edit'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAll((prev) => !prev);
                      setConfirmDeleteSelected(false);
                    }}
                    className="btn-tactile inline-flex h-8.5 items-center gap-1 rounded-lg border border-[#27272a] bg-black px-2.5 text-xs font-medium text-[#a1a1aa] hover:border-red-500/40 hover:text-red-300 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear All</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                className="btn-tactile inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-[#27272a] bg-black text-[#a1a1aa] hover:border-[#3f3f46] hover:text-white"
                aria-label="Close past orders drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Safe Clear All Confirmation Prompt */}
          {confirmClearAll && orders.length > 0 && (
            <div className="nix-accordion-in mt-3 rounded-xl border border-red-500/35 bg-red-500/[0.09] p-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2 text-xs text-red-200">
                <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>Clear all past orders? This cannot be undone.</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="btn-tactile rounded-lg border border-[#27272a] bg-black px-2.5 py-1.5 text-[11px] font-medium text-[#d4d4d8] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClearAll(false);
                    setEditMode(false);
                    setSelectedKeys([]);
                  }}
                  className="btn-tactile rounded-lg border border-red-500/60 bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                >
                  Confirm Clear All
                </button>
              </div>
            </div>
          )}

          {/* Edit Mode Sticky Bulk-Action Bar */}
          {editMode && orders.length > 0 && (
            <div className="nix-accordion-in mt-3 rounded-xl border border-[#00E676]/25 bg-black/90 p-2.5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#00E676]/50"
              >
                {allSelected ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[#00E676]" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-[#71717a]" />
                )}
                <span>{allSelected ? 'Deselect All' : 'Select All'}</span>
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedKeys.length === 0}
                  onClick={handleExportSelected}
                  className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 py-1.5 text-[11px] font-semibold text-[#e4e4e7] hover:border-[#00E676]/50 hover:text-[#00E676] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {exportSelectedDone ? (
                    <>
                      <Check className="h-3 w-3 text-[#00E676]" />
                      <span>Exported</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3 w-3" />
                      <span>Export Selected</span>
                    </>
                  )}
                </button>

                {confirmDeleteSelected && selectedKeys.length > 0 ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSelectedOrders(selectedKeys);
                        setSelectedKeys([]);
                        setConfirmDeleteSelected(false);
                      }}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-red-500/70 bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                    >
                      Confirm ({selectedKeys.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSelected(false)}
                      className="btn-tactile rounded-lg border border-[#27272a] bg-[#080B0A] px-2 py-1.5 text-[11px] text-[#a1a1aa] hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={selectedKeys.length === 0}
                    onClick={() => setConfirmDeleteSelected(true)}
                    className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-300 hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete Selected ({selectedKeys.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#18181b] bg-[#080B0A] text-[#71717a]">
                <OrderReceiptIcon className="h-6 w-6" />
              </div>
              <p className="mt-4 text-base font-bold text-white">
                No past orders yet
              </p>
              <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-[#a1a1aa]">
                Once you submit an order or claim a digital pack, your verified
                receipt, order tracker, and client desk links appear here.
              </p>
              <button
                type="button"
                onClick={onBrowseServices}
                className="btn-tactile mt-6 rounded-xl border border-[#00E676]/40 bg-[#00E676]/10 px-5 py-2.5 text-xs font-semibold text-[#00E676] hover:bg-[#00E676] hover:text-black"
              >
                Browse Services
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {keyedOrders.map(({ order, key }) => {
                const isSelected = selectedKeys.includes(key);
                const isDownloading = downloadingKey === key;
                const isDownloaded = downloadedKey === key;
                const isCopiedId = copiedOrderKey === key;
                const isCopiedInvite = copiedInviteKey === key;
                const lifecycle = normalizeOrderLifecycle(order.status, order.lifecycle);
                const statusMeta = getLifecycleDisplayMeta(lifecycle);
                const isTrackerExpanded = Boolean(expandedTrackerKeys[key]);

                return (
                  <li
                    key={key}
                    className={`nix-cv-card rounded-2xl border bg-[#080B0A] p-4 space-y-3.5 transition-colors duration-150 ${
                      editMode && isSelected
                        ? 'border-[#00E676]/60 bg-[#0B120E]'
                        : 'border-[#18181b] hover:border-[#27272a]'
                    }`}
                  >
                    {/* Order Header: Selection Checkbox (Edit Mode), Ref Badge, Order ID, Timestamp, Status & Individual Delete */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {editMode && (
                          <button
                            type="button"
                            onClick={() => toggleSelectKey(key)}
                            aria-label={`Select order ${order.orderRef}`}
                            aria-pressed={isSelected}
                            className={`btn-tactile mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border shrink-0 ${
                              isSelected
                                ? 'border-[#00E676] bg-[#00E676] text-black nix-check-pop'
                                : 'border-[#3f3f46] bg-black text-transparent hover:border-[#00E676]/60'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </button>
                        )}

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-md border border-[#00E676]/35 bg-[#00E676]/12 px-2 py-0.5 font-mono text-xs font-bold text-[#00E676]">
                              {order.orderRef}
                            </span>
                            <span className="font-mono text-xs font-medium text-[#d4d4d8]">
                              {order.orderId}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderId(order, key)}
                              className="btn-tactile inline-flex items-center gap-1 rounded-md border border-[#27272a] bg-black px-1.5 py-0.5 text-[10px] font-medium text-[#a1a1aa] hover:border-[#00E676]/50 hover:text-[#00E676]"
                              title="Copy Order ID"
                            >
                              {isCopiedId ? (
                                <>
                                  <Check className="h-2.5 w-2.5 text-[#00E676]" />
                                  <span className="text-[#00E676]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-2.5 w-2.5" />
                                  <span>Copy Order ID</span>
                                </>
                              )}
                            </button>
                          </div>

                          <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-[#71717a]">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span className="truncate">{formatOrderDate(order.date)}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${statusMeta.pillClasses}`}
                        >
                          {statusMeta.label}
                        </span>

                        {editMode && (
                          <button
                            type="button"
                            onClick={() => onDeleteOrder(key)}
                            aria-label={`Delete order ${order.orderRef}`}
                            title="Delete this order"
                            className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/35 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Client Handle & Contact Summary */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-[#18181b] bg-black/70 px-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.08em] text-[#71717a]">
                          Client &amp; Discord
                        </p>
                        <p className="mt-0.5 font-semibold text-white truncate">
                          {order.clientName}{' '}
                          <span className="font-mono font-normal text-[#00E676]">
                            ({order.discordHandle})
                          </span>
                        </p>
                      </div>
                      <div className="min-w-0 sm:border-l sm:border-[#18181b] sm:pl-3">
                        <p className="text-[10px] uppercase tracking-[0.08em] text-[#71717a]">
                          Contact
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#d4d4d8] truncate">
                          {order.contact || order.discordHandle}
                        </p>
                      </div>
                    </div>

                    {/* Itemized Services / Packs List */}
                    <div className="rounded-xl border border-[#18181b] bg-black/60 divide-y divide-[#18181b]">
                      {order.items.map((item, idx) => {
                        const normalizedAmount =
                          item.amountLabel === '₹0 / FREE DROP'
                            ? 'FREE DROP (₹0)'
                            : item.amountLabel;
                        const isFree =
                          normalizedAmount === 'FREE' ||
                          normalizedAmount === 'Free Request' ||
                          normalizedAmount.includes('FREE DROP') ||
                          normalizedAmount === '₹0';
                        return (
                          <div
                            key={`${key}-item-${idx}`}
                            className="px-3 py-2 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-medium text-white truncate">
                                  {item.title}
                                </p>
                                <p className="font-mono text-[10px] text-[#71717a]">
                                  {item.category} · ×{item.quantity}
                                </p>
                              </div>
                              <span
                                className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                                  isFree ? 'text-[#00E676]' : 'text-[#e4e4e7]'
                                }`}
                              >
                                {normalizedAmount}
                              </span>
                            </div>
                            {item.lineNote && (
                              <p className="text-[11px] text-[#a1a1aa] pl-2 border-l border-[#00E676]/40">
                                {item.lineNote}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {order.ownerNote && (
                      <div className="rounded-xl border border-[#00E676]/40 bg-[#00E676]/[0.07] px-3 py-2.5 text-xs">
                        <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#00E676]">
                          Owner / Production Desk Update
                        </p>
                        <p className="mt-1 text-[#e4e4e7] leading-relaxed whitespace-pre-wrap">
                          {order.ownerNote}
                        </p>
                      </div>
                    )}

                    {/* Billing Summary Strip */}
                    <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#18181b] bg-[#040605] px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717a]">
                          Total Amount
                        </p>
                        <p className="mt-0.5 font-mono tabular-nums text-sm font-bold text-white truncate">
                          {order.estimatedTotal}
                        </p>
                      </div>
                      <div className="min-w-0 border-l border-[#18181b] pl-3">
                        <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717a]">
                          Client Budget
                        </p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[#00E676] truncate">
                          {order.yourBudget}
                        </p>
                      </div>
                    </div>

                    {/* Dedicated Discord & Priority Desk Banner (Directly ABOVE Download Receipt) */}
                    <div className="rounded-xl border border-[#00E676]/25 bg-gradient-to-br from-[#06180f] via-[#080B0A] to-[#040605] p-3.5 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#5865F2]/35 bg-[#5865F2]/15 text-[#7289da] shrink-0">
                          <DiscordIcon className="h-4 w-4 text-[#5865F2]" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold tracking-tight text-white">
                            {discordBannerTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-[#a1a1aa]">
                            {discordBannerSubtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={effectiveDiscordInvite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-tactile inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#5865F2]/40 bg-[#5865F2]/15 px-3 text-xs font-semibold text-white hover:border-[#00E676]/50 hover:bg-[#5865F2]/25"
                        >
                          <DiscordIcon className="h-3.5 w-3.5 text-[#7984f5] shrink-0" />
                          <span>{discordBannerCta}</span>
                          <ExternalLink className="h-3 w-3 opacity-75 shrink-0" />
                        </a>

                        <button
                          type="button"
                          onClick={() => handleCopyDiscordInvite(key)}
                          aria-label="Copy Discord Invite"
                          title={isCopiedInvite ? 'Invite copied!' : 'Copy Invite'}
                          className="btn-tactile inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#27272a] bg-black px-3 text-xs font-medium text-[#d4d4d8] hover:border-[#00E676]/50 hover:text-[#00E676] shrink-0"
                        >
                          {isCopiedInvite ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#00E676]" />
                              <span className="text-[#00E676]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Copy Invite</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Live Review Status & Persistent Timer on Active Orders Under Review */}
                    {(lifecycle === 'Order Placed' || lifecycle === 'Seen') &&
                      !isTrackerExpanded && (
                        <OrderReviewTimerCard
                          createdAtIso={order.date}
                          windowHours={order.timerHours ?? copyOverrides?.orderTimerHours}
                          mode={copyOverrides?.orderTimerMode}
                          reviewTitle={copyOverrides?.orderReviewTitle}
                          reviewSubtitle={copyOverrides?.orderReviewSubtitle}
                          variant="compact"
                          discordUrl={effectiveDirectDiscordUrl}
                          emailAddress={effectiveEmailAddress}
                        />
                      )}

                    {/* Expandable Courier-Style A-to-Z Tracker */}
                    <div className="rounded-xl border border-[#18181b] bg-black/70 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTrackerKeys((prev) => ({
                            ...prev,
                            [key]: !prev[key],
                          }))
                        }
                        aria-expanded={isTrackerExpanded}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-[#080B0A] transition-colors"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Truck className="h-3.5 w-3.5 text-[#00E676] shrink-0" />
                          <span>Track Application &amp; Dispatch Logs (A–Z)</span>
                        </span>
                        {isTrackerExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#71717a]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#71717a]" />
                        )}
                      </button>

                      {isTrackerExpanded && (
                        <div className="nix-accordion-in border-t border-[#18181b] p-2.5">
                          <CourierOrderTracker
                            order={order}
                            windowHours={order.timerHours ?? copyOverrides?.orderTimerHours}
                            timerMode={copyOverrides?.orderTimerMode}
                            reviewTitle={copyOverrides?.orderReviewTitle}
                            reviewSubtitle={copyOverrides?.orderReviewSubtitle}
                            discordUrl={effectiveDirectDiscordUrl}
                            emailAddress={effectiveEmailAddress}
                            onDownloadReceipt={() => handleDownload(order, key)}
                            compact
                          />
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Row: Download Receipt + Re-Order */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownload(order, key)}
                        disabled={isDownloading}
                        className="btn-tactile sm:col-span-7 inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#00E676]/60 bg-[#00E676]/10 px-4 text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:cursor-not-allowed disabled:opacity-70"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Generating...</span>
                          </>
                        ) : isDownloaded ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Receipt Downloaded</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Download Receipt</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onReOrder(order)}
                        className="btn-tactile sm:col-span-5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3.5 text-xs font-semibold text-white hover:border-[#00E676]/50 hover:text-[#00E676]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Re-Order</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
