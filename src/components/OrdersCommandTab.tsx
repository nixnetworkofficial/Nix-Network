import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Loader2,
  MessageSquare,
  PackageCheck,
  Pencil,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyOrderDecisionWithSync,
  fetchAllOrdersFromFirebase,
  firebaseRecordToPastOrder,
  removeOrderWithSync,
  subscribeOwnerAllOrdersLive,
  type BlockedUserRecord,
  type FirebaseOrderRecord,
} from '../utils/firebaseSync';
import {
  QUICK_REJECTION_PRESETS,
  formatTrackerTimestamp,
  getLifecycleDisplayMeta,
  type OrderWorkflowAction,
} from '../utils/orderTracking';
import { formatAuditTimestamp } from '../utils/auditLogs';
import { downloadReceiptPng } from '../utils/receiptGenerator';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';
import { EditOrderModal } from './EditOrderModal';
import { BlockUserModal } from './BlockUserModal';

interface OrdersCommandTabProps {
  onPendingCountChange?: (count: number) => void;
}

type OrderStatusFilter =
  | 'ALL'
  | 'UNDER_REVIEW'
  | 'SEEN'
  | 'CLAIMED_APPROVED'
  | 'REJECTED'
  | 'DELIVERED';

const STATUS_FILTER_PILLS: { id: OrderStatusFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'UNDER_REVIEW', label: 'Under Review' },
  { id: 'SEEN', label: 'Seen' },
  { id: 'CLAIMED_APPROVED', label: 'Claimed / Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'DELIVERED', label: 'Delivered' },
];

function isPendingOrderRecord(rec: FirebaseOrderRecord): boolean {
  if (rec.status === 'rejected') return false;
  if (rec.deliveryStatus === 'delivered' || rec.deliveredAt) return false;
  return rec.status === 'reviewing' || !rec.claimedAt;
}

export function OrdersCommandTab({ onPendingCountChange }: OrdersCommandTabProps) {
  const [orders, setOrders] = useState<FirebaseOrderRecord[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [syncStatus, setSyncStatus] = useState<
    'connecting' | 'live' | 'polling' | 'offline'
  >('connecting');
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebouncedValue(searchQuery, 90);
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('ALL');

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteRef, setConfirmDeleteRef] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingRef, setDownloadingRef] = useState<string | null>(null);

  // Rejection Modal state
  const [rejectTarget, setRejectTarget] = useState<FirebaseOrderRecord | null>(null);
  const [selectedPreset, setSelectedPreset] = useState('custom');
  const [rejectReason, setRejectReason] = useState('');
  const [rejectHow, setRejectHow] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const { mounted: rejectMounted, closing: rejectClosing } = useAnimatedPresence(
    Boolean(rejectTarget),
    260
  );

  // Edit Order & Block User modal state
  const [editTarget, setEditTarget] = useState<FirebaseOrderRecord | null>(null);
  const [blockTarget, setBlockTarget] = useState<FirebaseOrderRecord | null>(null);
  const [toastNotice, setToastNotice] = useState<{
    type: 'ok' | 'danger';
    text: string;
  } | null>(null);

  // Suppress deleted orderRefs briefly against racing SSE ticks
  const [deletedRefs, setDeletedRefs] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    return subscribeOwnerAllOrdersLive(
      (records) => {
        setOrders(records);
        setLoadingInitial(false);
      },
      (status) => setSyncStatus(status)
    );
  }, []);

  const visibleOrders = useMemo(
    () => orders.filter((r) => !deletedRefs.has(r.orderRef)),
    [orders, deletedRefs]
  );

  useEffect(() => {
    const pendingCount = visibleOrders.filter(isPendingOrderRecord).length;
    onPendingCountChange?.(pendingCount);
  }, [visibleOrders, onPendingCountChange]);

  const statusCounts = useMemo(() => {
    const c: Record<OrderStatusFilter, number> = {
      ALL: visibleOrders.length,
      UNDER_REVIEW: 0,
      SEEN: 0,
      CLAIMED_APPROVED: 0,
      REJECTED: 0,
      DELIVERED: 0,
    };
    for (const rec of visibleOrders) {
      const mapped = firebaseRecordToPastOrder(rec);
      const lc = mapped.lifecycle ?? 'Order Placed';
      if (lc === 'Rejected') c.REJECTED += 1;
      else if (lc === 'Delivered') c.DELIVERED += 1;
      else if (lc === 'Claimed' || lc === 'In Production') c.CLAIMED_APPROVED += 1;
      else if (lc === 'Seen' || Boolean(rec.seenAt)) c.SEEN += 1;
      else c.UNDER_REVIEW += 1;
    }
    return c;
  }, [visibleOrders]);

  const filteredOrders = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return visibleOrders.filter((rec) => {
      const mapped = firebaseRecordToPastOrder(rec);
      const lc = mapped.lifecycle ?? 'Order Placed';

      if (statusFilter === 'UNDER_REVIEW' && (lc !== 'Order Placed' || Boolean(rec.seenAt))) {
        return false;
      }
      if (statusFilter === 'SEEN' && lc !== 'Seen' && !(lc === 'Order Placed' && Boolean(rec.seenAt))) {
        return false;
      }
      if (statusFilter === 'CLAIMED_APPROVED' && lc !== 'Claimed' && lc !== 'In Production') {
        return false;
      }
      if (statusFilter === 'REJECTED' && lc !== 'Rejected') return false;
      if (statusFilter === 'DELIVERED' && lc !== 'Delivered') return false;

      if (!q) return true;
      const itemsHaystack = rec.items
        .map((i) => `${i.title} ${i.category} ${i.lineNote || ''}`)
        .join(' ');
      return `${rec.orderRef} ${rec.orderId} ${rec.clientName} ${rec.discordHandle} ${rec.contact} ${rec.total} ${rec.notes} ${rec.ownerNote || ''} ${itemsHaystack}`
        .toLowerCase()
        .includes(q);
    });
  }, [visibleOrders, statusFilter, debouncedQuery]);

  const handleManualRefresh = async () => {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    try {
      const list = await fetchAllOrdersFromFirebase();
      setOrders(list);
    } finally {
      setManualRefreshing(false);
    }
  };

  const handleWorkflowAction = async (
    record: FirebaseOrderRecord,
    action: OrderWorkflowAction,
    options?: {
      reason?: string;
      reviewNote?: string;
      nextSteps?: string;
    }
  ) => {
    setConfirmDeleteRef(null);
    setBusyKey(`${record.orderRef}:${action}`);
    try {
      const { updatedRecord } = await applyOrderDecisionWithSync(record, action, {
        ...options,
        actor: 'Owner (Admin)',
      });
      setOrders((prev) =>
        prev.map((o) => (o.orderRef === updatedRecord.orderRef ? updatedRecord : o))
      );
    } finally {
      setBusyKey(null);
    }
  };

  const showToast = (type: 'ok' | 'danger', text: string) => {
    setToastNotice({ type, text });
    window.setTimeout(
      () => setToastNotice((prev) => (prev?.text === text ? null : prev)),
      3200
    );
  };

  const handleConfirmDeleteOrder = async (record: FirebaseOrderRecord) => {
    setConfirmDeleteRef(null);
    setBusyKey(`${record.orderRef}:delete`);
    setDeletedRefs((prev) => {
      const next = new Set(prev);
      next.add(record.orderRef);
      return next;
    });
    setOrders((prev) => prev.filter((o) => o.orderRef !== record.orderRef));

    await removeOrderWithSync(record, 'Owner (Admin)');
    showToast('danger', `Removed order #${record.orderRef} & logged to audit feed.`);
    setBusyKey(null);
  };

  const handleOrderEdited = (updated: FirebaseOrderRecord) => {
    setOrders((prev) =>
      prev.map((o) => (o.orderRef === updated.orderRef ? updated : o))
    );
    showToast('ok', `Order #${updated.orderRef} updated & synced live.`);
  };

  const handleUserBlocked = (blocked: BlockedUserRecord) => {
    const label = blocked.discordHandle || blocked.contact || blocked.clientUid || 'User';
    showToast('danger', `Blocked ${label} — checkout restricted across Nix Network.`);
  };

  const openRejectModal = (record: FirebaseOrderRecord) => {
    setRejectTarget(record);
    setRejectReason(record.rejectionReason || '');
    setRejectHow(record.rejectionHow || record.rejectionNextSteps || '');
    setSelectedPreset('custom');
    setRejectError(null);
  };

  const applyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    setRejectError(null);
    const preset = QUICK_REJECTION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      setRejectReason('');
      setRejectHow('');
      return;
    }
    setRejectReason(preset.reason);
    setRejectHow(preset.how);
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const trimmedWhy = rejectReason.trim();
    if (!trimmedWhy) {
      setRejectError('Please choose a preset or enter the exact rejection reason.');
      return;
    }
    const trimmedHow =
      rejectHow.trim() || 'Message @nixhil___ on Discord with full details to resubmit.';
    const target = rejectTarget;
    setRejectTarget(null);
    setRejectError(null);
    await handleWorkflowAction(target, 'reject', {
      reason: trimmedWhy,
      reviewNote: trimmedHow,
      nextSteps: trimmedHow,
    });
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(
        () => setCopiedKey((prev) => (prev === key ? null : prev)),
        1800
      );
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadReceipt = async (record: FirebaseOrderRecord) => {
    if (downloadingRef) return;
    setDownloadingRef(record.orderRef);
    try {
      const totalCount = record.items.reduce(
        (sum, item) => sum + Math.max(1, item.quantity || 1),
        0
      );
      await downloadReceiptPng({
        orderRef: record.orderRef,
        orderId: record.orderId,
        clientName: record.clientName,
        discordTag: record.discordHandle,
        contact: record.contact || record.discordHandle,
        totalLabel: record.total,
        budgetLabel: record.yourBudget || 'Matches Estimate',
        items: record.items,
        itemCount: totalCount,
        notes: record.notes,
        timestampIso: record.createdAt,
        discordOk: record.channels.discord !== 'Failed',
        emailOk: record.channels.gmail !== 'Failed',
      });
    } catch {
      // Ignore canvas failures
    } finally {
      setDownloadingRef(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search + Live Firebase Sync Status + Manual Refresh */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search NX- ref, client name, Discord handle, or service..."
            className="h-10 w-full rounded-xl border border-[#18181b] bg-black pl-9 pr-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold ${
              syncStatus === 'offline'
                ? 'border-red-500/35 bg-red-500/10 text-red-300'
                : 'border-[#00E676]/30 bg-[#00E676]/10 text-[#00E676]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                syncStatus === 'offline' ? 'bg-red-400' : 'nix-live-dot bg-[#00E676]'
              }`}
            />
            <span>
              {syncStatus === 'live'
                ? 'Firebase Live'
                : syncStatus === 'polling'
                ? 'Live Sync (3s)'
                : syncStatus === 'offline'
                ? 'Offline'
                : 'Connecting…'}
            </span>
          </span>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={manualRefreshing}
            className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/45 bg-[#00E676]/12 px-3.5 text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${manualRefreshing ? 'animate-spin' : ''}`}
            />
            <span>{manualRefreshing ? 'Refreshing…' : 'Refresh Orders'}</span>
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#18181b] bg-black/75 p-2">
        {STATUS_FILTER_PILLS.map((pill) => {
          const active = statusFilter === pill.id;
          const isRejected = pill.id === 'REJECTED';
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`btn-tactile inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                active
                  ? isRejected
                    ? 'border-red-500/60 bg-red-500/15 text-red-300'
                    : 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                  : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
              }`}
            >
              <span>{pill.label}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-85">
                {statusCounts[pill.id]}
              </span>
            </button>
          );
        })}
      </div>

      {toastNotice && (
        <div
          className={`nix-accordion-in flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            toastNotice.type === 'danger'
              ? 'border-red-500/45 bg-red-500/12 text-red-200'
              : 'border-[#00E676]/45 bg-[#00E676]/12 text-[#00E676]'
          }`}
        >
          <span>{toastNotice.text}</span>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
            className="text-[11px] opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* High-Volume Order Feed */}
      {loadingInitial ? (
        <div className="rounded-2xl border border-[#18181b] bg-black px-6 py-12 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#00E676]" />
          <p className="mt-3 text-xs font-medium text-[#a1a1aa]">
            Syncing live orders from Firebase Realtime Database…
          </p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-[#18181b] bg-black px-6 py-12 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#18181b] bg-[#080B0A] text-[#52525b]">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-white">
            {visibleOrders.length === 0
              ? 'No client orders synced yet'
              : 'No orders match this filter'}
          </p>
          <p className="mt-1 text-xs text-[#71717a]">
            {visibleOrders.length === 0
              ? 'New storefront checkouts from any device appear here instantly.'
              : 'Try another search keyword or switch status filter above.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredOrders.map((rec) => {
            const past = firebaseRecordToPastOrder(rec);
            const lc = past.lifecycle ?? 'Order Placed';
            const lcMeta = getLifecycleDisplayMeta(lc);
            const isSeen = Boolean(rec.seenAt) || lc !== 'Order Placed';
            const isConfirmingDel = confirmDeleteRef === rec.orderRef;
            const totalItems = rec.items.reduce(
              (sum, it) => sum + Math.max(1, it.quantity || 1),
              0
            );
            const isBusy = busyKey?.startsWith(`${rec.orderRef}:`) ?? false;

            const summaryText = [
              `Nix Network Order — ${rec.orderRef} (${rec.orderId})`,
              `Status: ${lcMeta.label}`,
              `Date: ${formatAuditTimestamp(rec.createdAt)}`,
              `Client: ${rec.clientName} (${rec.discordHandle})`,
              `Contact: ${rec.contact || 'Not provided'}`,
              `Total: ${rec.total} | Budget: ${rec.yourBudget}`,
              '',
              'Services:',
              ...rec.items.map(
                (i) => `• [${i.category}] ${i.title} ×${i.quantity} — ${i.amountLabel}`
              ),
              rec.notes ? `\nBrief: ${rec.notes}` : '',
            ]
              .filter(Boolean)
              .join('\n');

            return (
              <div
                key={rec.orderRef}
                className="nix-cv-card rounded-2xl border border-[#00E676]/22 bg-black overflow-hidden transition-colors hover:border-[#00E676]/40"
              >
                {/* Header Strip */}
                <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#18181b] bg-[#080B0A] px-4 py-3.5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg border border-[#00E676]/35 bg-[#00E676]/12 px-2 py-0.5 font-mono text-xs font-extrabold text-[#00E676]">
                        #{rec.orderRef}
                      </span>
                      <span className="font-mono text-[11px] text-[#71717a]">
                        {rec.orderId}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${lcMeta.pillClasses}`}
                      >
                        {lcMeta.label}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#71717a]">
                      <Clock className="h-3 w-3 shrink-0 text-[#00E676]/75" />
                      <span>Placed {formatAuditTimestamp(rec.createdAt)}</span>
                      {rec.seenAt && (
                        <span>· Seen {formatTrackerTimestamp(rec.seenAt)}</span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="font-mono tabular-nums text-base font-extrabold text-[#00E676]">
                      {rec.total}
                    </span>
                    <span className="font-mono text-[10px] text-[#71717a]">
                      {totalItems} {totalItems === 1 ? 'item' : 'items'} • Budget:{' '}
                      {rec.yourBudget || 'Matches Estimate'}
                    </span>
                  </div>
                </div>

                {/* Client & Service Breakdown */}
                <div className="px-4 py-3.5 space-y-3">
                  <div className="grid gap-2 sm:grid-cols-3 text-xs">
                    <div className="rounded-xl border border-[#18181b] bg-[#080B0A] px-3 py-2">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#71717a]">
                        Client Name
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-white truncate">
                        <User className="h-3 w-3 text-[#00E676] shrink-0" />
                        <span className="truncate">{rec.clientName}</span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#18181b] bg-[#080B0A] px-3 py-2">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#71717a]">
                        Discord Handle
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[#00E676] truncate">
                        <MessageSquare className="h-3 w-3 shrink-0" />
                        <span className="truncate">{rec.discordHandle}</span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#18181b] bg-[#080B0A] px-3 py-2">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#71717a]">
                        Contact Details
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[#e4e4e7] truncate">
                        <Wallet className="h-3 w-3 text-[#00E676] shrink-0" />
                        <span className="truncate">{rec.contact || rec.discordHandle}</span>
                      </p>
                    </div>
                  </div>

                  {/* Itemized Services */}
                  <div className="rounded-xl border border-[#18181b] bg-[#050706] p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#18181b]">
                      <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#71717a]">
                        Ordered Services &amp; Packs
                      </span>
                      <div className="flex items-center gap-1.5 text-[9.5px] font-mono">
                        <span
                          className={
                            rec.channels.discord !== 'Failed'
                              ? 'text-[#00E676]'
                              : 'text-[#71717a]'
                          }
                        >
                          Discord {rec.channels.discord === 'Failed' ? '!' : '✓'}
                        </span>
                        <span className="text-[#3f3f46]">·</span>
                        <span
                          className={
                            rec.channels.telegram !== 'Failed'
                              ? 'text-[#00E676]'
                              : 'text-[#71717a]'
                          }
                        >
                          TG {rec.channels.telegram === 'Failed' ? '!' : '✓'}
                        </span>
                        <span className="text-[#3f3f46]">·</span>
                        <span
                          className={
                            rec.channels.gmail !== 'Failed'
                              ? 'text-[#00E676]'
                              : 'text-[#71717a]'
                          }
                        >
                          Gmail {rec.channels.gmail === 'Failed' ? '!' : '✓'}
                        </span>
                      </div>
                    </div>

                    {rec.items.map((item, idx) => (
                      <div
                        key={`${rec.orderRef}-${idx}`}
                        className="py-0.5 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-white">{item.title}</span>
                            <span className="ml-1.5 text-[10.5px] text-[#71717a]">
                              [{item.category}] ×{item.quantity}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-[#00E676] shrink-0">
                            {item.amountLabel}
                          </span>
                        </div>
                        {item.lineNote && (
                          <p className="text-[11px] text-[#a1a1aa] pl-2 border-l border-[#00E676]/40">
                            {item.lineNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {rec.ownerNote && (
                    <div className="rounded-xl border border-[#00E676]/35 bg-[#00E676]/[0.06] px-3 py-2 text-xs text-[#e4e4e7]">
                      <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#00E676] mr-2">
                        Owner Update ({rec.timerHours}h timer):
                      </span>
                      <span className="whitespace-pre-wrap">{rec.ownerNote}</span>
                    </div>
                  )}

                  {rec.notes && (
                    <div className="rounded-xl border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-[#d4d4d8]">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#71717a] mr-2">
                        Brief:
                      </span>
                      <span className="whitespace-pre-wrap">{rec.notes}</span>
                    </div>
                  )}

                  {lc === 'Rejected' && rec.rejectionReason && (
                    <div className="rounded-xl border border-red-500/35 bg-red-500/[0.08] px-3 py-2.5 text-xs space-y-1">
                      <p className="font-bold text-red-300">
                        Why: <span className="font-normal text-red-200">{rec.rejectionReason}</span>
                      </p>
                      {(rec.rejectionHow || rec.rejectionNextSteps) && (
                        <p className="font-bold text-red-300">
                          Next Steps:{' '}
                          <span className="font-normal text-red-200">
                            {rec.rejectionNextSteps || rec.rejectionHow}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Quick Utilities + Edit / Block Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditTarget(rec)}
                        disabled={isBusy}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#00E676]/55 bg-[#00E676]/15 px-2.5 text-[10.5px] font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBlockTarget(rec)}
                        disabled={isBusy}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-red-500/45 bg-red-500/10 px-2.5 text-[10.5px] font-bold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <Ban className="h-3 w-3" />
                        <span>Block User</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(`${rec.orderRef}:id`, `${rec.orderRef} (${rec.orderId})`)
                        }
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-[10.5px] font-semibold text-[#e4e4e7] hover:border-[#00E676]/50 hover:text-[#00E676]"
                      >
                        {copiedKey === `${rec.orderRef}:id` ? (
                          <>
                            <Check className="h-3 w-3 text-[#00E676]" />
                            <span>Copied ID</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy ID</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyText(`${rec.orderRef}:sum`, summaryText)}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-[10.5px] font-semibold text-[#e4e4e7] hover:border-[#00E676]/50 hover:text-[#00E676]"
                      >
                        {copiedKey === `${rec.orderRef}:sum` ? (
                          <>
                            <Check className="h-3 w-3 text-[#00E676]" />
                            <span>Copied Summary</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy Summary</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(rec)}
                        disabled={downloadingRef === rec.orderRef}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#00E676]/40 bg-[#00E676]/10 px-2.5 text-[10.5px] font-semibold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-60"
                      >
                        {downloadingRef === rec.orderRef ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        <span>Receipt (.PNG)</span>
                      </button>
                    </div>

                    {(lc === 'Rejected' ||
                      lc === 'Delivered' ||
                      lc === 'Claimed' ||
                      lc === 'In Production') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleWorkflowAction(rec, 'reset_review')}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-[10.5px] font-medium text-[#71717a] hover:text-white disabled:opacity-50"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>Reset Review</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Clear 6-Action Order Decision Console */}
                <div className="border-t border-[#18181b] bg-[#080B0A] px-4 py-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {/* 1. Mark Seen */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleWorkflowAction(rec, 'mark_seen')}
                      className={`btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${
                        isSeen
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300'
                          : 'border-[#27272a] bg-black text-white hover:border-cyan-400/50 hover:text-cyan-300'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      <span>{isSeen ? 'Seen ✓' : 'Mark Seen'}</span>
                    </button>

                    {/* 2. Accept / Claim */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleWorkflowAction(rec, 'claim')}
                      className={`btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${
                        lc === 'Claimed' || lc === 'In Production' || lc === 'Delivered'
                          ? 'border-[#00E676] bg-[#00E676] text-black'
                          : 'border-[#00E676]/45 bg-[#00E676]/12 text-[#00E676] hover:bg-[#00E676] hover:text-black'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Accept / Claim</span>
                    </button>

                    {/* 3. Approve & Start */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleWorkflowAction(rec, 'approve_start')}
                      className={`btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${
                        lc === 'In Production'
                          ? 'border-[#00E676] bg-[#00E676] text-black'
                          : 'border-[#00E676]/35 bg-black text-[#00E676] hover:border-[#00E676] hover:bg-[#00E676]/15'
                      }`}
                    >
                      <Rocket className="h-3.5 w-3.5 shrink-0" />
                      <span>Approve &amp; Start</span>
                    </button>

                    {/* 4. Reject (With Reason) */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openRejectModal(rec)}
                      className={`btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${
                        lc === 'Rejected'
                          ? 'border-red-500 bg-red-600 text-white'
                          : 'border-red-500/45 bg-red-500/12 text-red-300 hover:bg-red-500/20'
                      }`}
                    >
                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Reject (With Reason)</span>
                    </button>

                    {/* 5. Mark Delivered / Reached */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleWorkflowAction(rec, 'deliver')}
                      className={`btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${
                        lc === 'Delivered'
                          ? 'border-[#00E676] bg-[#00E676] text-black'
                          : 'border-[#27272a] bg-black text-white hover:border-[#00E676]/60 hover:text-[#00E676]'
                      }`}
                    >
                      <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Mark Delivered / Reached</span>
                    </button>

                    {/* 6. Remove Order (fast two-tap confirmation) */}
                    {isConfirmingDel ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirmDeleteOrder(rec)}
                          className="btn-tactile flex-1 min-h-[38px] rounded-xl border border-red-500 bg-red-600 px-2.5 text-[11px] font-bold text-white hover:bg-red-500"
                        >
                          Confirm Delete?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRef(null)}
                          className="btn-tactile min-h-[38px] rounded-xl border border-[#27272a] bg-black px-2.5 text-[11px] text-[#a1a1aa] hover:text-white"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteRef(rec.orderRef)}
                        className="btn-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3 py-2 text-[11px] font-bold text-[#a1a1aa] hover:border-red-500/45 hover:bg-red-500/12 hover:text-red-300 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* High-Contrast Reject Application Modal */}
      {rejectMounted && rejectTarget && (
        <div
          className={`${
            rejectClosing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
          } fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4`}
          role="dialog"
          aria-modal="true"
          aria-label="Reject Order Application"
          onClick={() => setRejectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${
              rejectClosing ? 'nix-modal-out' : 'nix-modal-in'
            } w-full max-w-[460px] rounded-2xl border border-red-500/40 bg-[#080B0A] p-5 shadow-2xl space-y-4`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/40 bg-red-500/15 text-red-400 shrink-0">
                  <XCircle className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Reject Order • #{rejectTarget.orderRef}
                  </h3>
                  <p className="text-[11px] text-[#a1a1aa]">
                    {rejectTarget.clientName} ({rejectTarget.discordHandle})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                aria-label="Close reject modal"
                className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#71717a] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Reason Chips */}
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#71717a] mb-2">
                Quick Reason Chips
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REJECTION_PRESETS.map((preset) => {
                  const active = selectedPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`btn-tactile rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        active
                          ? 'border-red-500 bg-red-500/20 text-red-200'
                          : 'border-[#27272a] bg-black text-[#a1a1aa] hover:border-red-500/40 hover:text-white'
                      }`}
                    >
                      {preset.chipLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-white mb-1">
                  Why (Exact Reason Shown to Customer) *
                </label>
                <textarea
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectError) setRejectError(null);
                  }}
                  placeholder="Explain clearly why the order could not be accepted..."
                  className="w-full resize-none rounded-xl border border-[#27272a] bg-black px-3 py-2 text-xs text-white placeholder-[#52525b] focus:border-red-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-white mb-1">
                  How / Next Steps (What the Customer Should Do)
                </label>
                <textarea
                  rows={2}
                  value={rejectHow}
                  onChange={(e) => setRejectHow(e.target.value)}
                  placeholder="e.g., DM @nixhil___ on Discord with references or updated brief to re-apply."
                  className="w-full resize-none rounded-xl border border-[#27272a] bg-black px-3 py-2 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
                />
              </div>
            </div>

            {rejectError && (
              <p className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] font-medium text-red-300">
                {rejectError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="btn-tactile h-9 rounded-xl border border-[#27272a] bg-black px-4 text-xs font-semibold text-[#d4d4d8] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-500"
              >
                <XCircle className="h-3.5 w-3.5" />
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Edit Order Modal */}
      <EditOrderModal
        record={editTarget}
        actor="Owner (Admin)"
        onClose={() => setEditTarget(null)}
        onSaved={handleOrderEdited}
      />

      {/* Block User / Anti-Spam Ban Modal */}
      <BlockUserModal
        record={blockTarget}
        onClose={() => setBlockTarget(null)}
        onBlocked={handleUserBlocked}
      />
    </div>
  );
}
