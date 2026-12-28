import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  LogOut,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  applyManagerOrderDecisionWithSync,
  fetchAllOrdersFromFirebase,
  firebaseRecordToPastOrder,
  subscribeOwnerAllOrdersLive,
  subscribeSecuritySettingsLive,
  type FirebaseOrderRecord,
} from '../utils/firebaseSync';
import {
  QUICK_REJECTION_PRESETS,
  getLifecycleDisplayMeta,
} from '../utils/orderTracking';
import { formatAuditTimestamp } from '../utils/auditLogs';
import {
  clearManagerSession,
  evaluateManagerSessionValidity,
  isSessionIdleExpired,
  readManagerSession,
  sanitizeTextInput,
  touchManagerSessionActivity,
  type ManagerAllowedAction,
} from '../utils/securityAuth';
import { useDebouncedValue } from '../utils/useDebouncedValue';

type ManagerFilter = 'ALL' | 'UNDER_REVIEW' | 'ACTIVE' | 'REJECTED' | 'DELIVERED';

const MANAGER_FILTERS: { id: ManagerFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'UNDER_REVIEW', label: 'Under Review' },
  { id: 'ACTIVE', label: 'Claimed / Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'DELIVERED', label: 'Delivered' },
];

interface ManagerDeskViewProps {
  open: boolean;
  sessionVersion: number;
  onLockExit: () => void;
  onForceTerminate: (reason: string) => void;
}

function matchesManagerFilter(order: FirebaseOrderRecord, filter: ManagerFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'UNDER_REVIEW') {
    return (
      order.status === 'reviewing' &&
      order.deliveryStatus !== 'delivered' &&
      order.deliveryStatus !== 'halted'
    );
  }
  if (filter === 'ACTIVE') {
    return (
      (order.status === 'claimed' || order.status === 'approved') &&
      order.deliveryStatus !== 'delivered'
    );
  }
  if (filter === 'REJECTED') {
    return order.status === 'rejected' || order.deliveryStatus === 'halted';
  }
  return order.deliveryStatus === 'delivered' || Boolean(order.deliveredAt);
}

export function ManagerDeskView({
  open,
  sessionVersion,
  onLockExit,
  onForceTerminate,
}: ManagerDeskViewProps) {
  const [orders, setOrders] = useState<FirebaseOrderRecord[]>([]);
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'live' | 'polling' | 'offline'>(
    'connecting'
  );
  const [securityStatus, setSecurityStatus] = useState<
    'connecting' | 'live' | 'polling' | 'offline'
  >('connecting');
  const [refreshing, setRefreshing] = useState(false);

  const [filter, setFilter] = useState<ManagerFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebouncedValue(searchQuery, 90);

  const [busyOrderRef, setBusyOrderRef] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rejectingRef, setRejectingRef] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState('custom');
  const [rejectReason, setRejectReason] = useState('');
  const [rejectNextSteps, setRejectNextSteps] = useState('');
  const [rejectFormError, setRejectFormError] = useState<string | null>(null);

  const lastActivityWriteRef = useRef<number>(Date.now());
  const terminateRef = useRef(onForceTerminate);
  terminateRef.current = onForceTerminate;

  // Live security listener: instant kill-switch & session revocation
  useEffect(() => {
    if (!open) return;
    return subscribeSecuritySettingsLive(
      (settings) => {
        const verdict = evaluateManagerSessionValidity(settings, sessionVersion);
        if (!verdict.valid) {
          clearManagerSession();
          terminateRef.current(
            verdict.reason || 'Manager access has been disabled by the Owner.'
          );
        }
      },
      (status) => setSecurityStatus(status)
    );
  }, [open, sessionVersion]);

  // 30-minute idle auto-lock
  useEffect(() => {
    if (!open) return;
    touchManagerSessionActivity();

    const onActivity = () => {
      const now = Date.now();
      if (now - lastActivityWriteRef.current > 15_000) {
        lastActivityWriteRef.current = now;
        touchManagerSessionActivity();
      }
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    const checkId = window.setInterval(() => {
      const session = readManagerSession();
      if (!session || isSessionIdleExpired(session.lastActiveAt)) {
        clearManagerSession();
        terminateRef.current('Session auto-locked after 30 minutes of inactivity.');
      }
    }, 20_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      window.clearInterval(checkId);
    };
  }, [open]);

  // Live orders feed (read-only stream)
  useEffect(() => {
    if (!open) return;
    return subscribeOwnerAllOrdersLive(
      (records) => setOrders(records),
      (status) => setSyncStatus(status)
    );
  }, [open]);

  // Prevent background page scroll while full-screen desk is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  const counts = useMemo(() => {
    const c: Record<ManagerFilter, number> = {
      ALL: orders.length,
      UNDER_REVIEW: 0,
      ACTIVE: 0,
      REJECTED: 0,
      DELIVERED: 0,
    };
    for (const o of orders) {
      if (matchesManagerFilter(o, 'UNDER_REVIEW')) c.UNDER_REVIEW += 1;
      if (matchesManagerFilter(o, 'ACTIVE')) c.ACTIVE += 1;
      if (matchesManagerFilter(o, 'REJECTED')) c.REJECTED += 1;
      if (matchesManagerFilter(o, 'DELIVERED')) c.DELIVERED += 1;
    }
    return c;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (!matchesManagerFilter(order, filter)) return false;
      if (!q) return true;
      const itemNames = order.items.map((i) => i.title).join(' ');
      return `${order.orderRef} ${order.orderId} ${order.clientName} ${order.discordHandle} ${order.contact} ${order.total} ${itemNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [orders, filter, debouncedQuery]);

  if (!open) return null;

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const next = await fetchAllOrdersFromFirebase();
      setOrders(next);
    } finally {
      setRefreshing(false);
    }
  };

  const handleManagerAction = async (
    record: FirebaseOrderRecord,
    action: ManagerAllowedAction,
    opts?: { reason?: string; nextSteps?: string }
  ) => {
    if (busyOrderRef) return;
    setErrorMsg(null);
    setBusyOrderRef(record.orderRef);
    try {
      const { updatedRecord } = await applyManagerOrderDecisionWithSync(record, action, {
        reason: opts?.reason,
        reviewNote: opts?.nextSteps,
        nextSteps: opts?.nextSteps,
      });
      setOrders((prev) =>
        prev.map((o) => (o.orderRef === updatedRecord.orderRef ? updatedRecord : o))
      );
      if (action === 'mark_seen') {
        setToastMsg(`Order #${record.orderRef} marked Seen`);
      } else if (action === 'claim') {
        setToastMsg(`Order #${record.orderRef} claimed`);
      } else if (action === 'approve_start') {
        setToastMsg(`Order #${record.orderRef} approved & started`);
      } else {
        setToastMsg(`Order #${record.orderRef} rejected with reason`);
      }
      if (action === 'reject') {
        setRejectingRef(null);
        setRejectReason('');
        setRejectNextSteps('');
        setSelectedPreset('custom');
        setRejectFormError(null);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to apply order action right now.'
      );
    } finally {
      setBusyOrderRef(null);
    }
  };

  const handleOpenReject = (orderRef: string) => {
    if (rejectingRef === orderRef) {
      setRejectingRef(null);
      setRejectFormError(null);
      return;
    }
    setRejectingRef(orderRef);
    setSelectedPreset('custom');
    setRejectReason('');
    setRejectNextSteps('');
    setRejectFormError(null);
  };

  const handleApplyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    setRejectFormError(null);
    const preset = QUICK_REJECTION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      setRejectReason('');
      setRejectNextSteps('');
      return;
    }
    setRejectReason(preset.reason);
    setRejectNextSteps(preset.how);
  };

  const handleConfirmReject = (record: FirebaseOrderRecord) => {
    const cleanReason = sanitizeTextInput(rejectReason, 400);
    const cleanNext = sanitizeTextInput(rejectNextSteps, 400);
    if (!cleanReason) {
      setRejectFormError('Please provide the rejection reason (Why).');
      return;
    }
    if (!cleanNext) {
      setRejectFormError('Please provide next steps (How / Next Steps).');
      return;
    }
    setRejectFormError(null);
    void handleManagerAction(record, 'reject', {
      reason: cleanReason,
      nextSteps: cleanNext,
    });
  };

  const effectiveStatus =
    syncStatus === 'offline' || securityStatus === 'offline'
      ? 'offline'
      : syncStatus === 'live'
      ? 'live'
      : 'polling';

  return (
    <div
      className="fixed inset-0 z-[75] flex flex-col overflow-x-hidden bg-[#040605] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Nix Network Manager Order Desk"
    >
      {/* Top Executive Header */}
      <header className="shrink-0 border-b border-[#18181b] bg-[#080B0A] px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#00E676]/35 bg-[#00E676]/12 text-[#00E676]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base truncate">
                Nix Network • Manager Order Desk
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                <span
                  className={`inline-flex items-center gap-1.5 font-mono uppercase tracking-[0.06em] ${
                    effectiveStatus === 'live'
                      ? 'text-[#00E676]'
                      : effectiveStatus === 'offline'
                      ? 'text-red-400'
                      : 'text-amber-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      effectiveStatus === 'live'
                        ? 'bg-[#00E676]'
                        : effectiveStatus === 'offline'
                        ? 'bg-red-400'
                        : 'bg-amber-300'
                    }`}
                  />
                  {effectiveStatus === 'live'
                    ? 'Live Sync'
                    : effectiveStatus === 'offline'
                    ? 'Offline'
                    : 'Syncing'}
                </span>
                <span className="text-[#52525b]">•</span>
                <span className="font-mono text-[#a1a1aa]">
                  {counts.UNDER_REVIEW} pending triage
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3 text-xs font-semibold text-[#d4d4d8] hover:border-[#3f3f46] hover:text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                clearManagerSession();
                onLockExit();
              }}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 text-xs font-bold text-red-200 hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Lock &amp; Exit</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Feed */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-4">
          {toastMsg && (
            <div className="nix-accordion-in flex items-center gap-2 rounded-xl border border-[#00E676]/45 bg-[#00E676]/12 px-4 py-2.5 text-xs font-bold text-[#00E676]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/45 bg-red-500/12 px-4 py-2.5 text-xs font-semibold text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Search & Status Filters */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#18181b] bg-[#080B0A] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order ref, client, handle…"
                className="h-10 w-full rounded-xl border border-[#27272a] bg-black pl-9 pr-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MANAGER_FILTERS.map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[#00E676] bg-[#00E676] text-black'
                        : 'border-[#27272a] bg-black text-[#a1a1aa] hover:border-[#3f3f46] hover:text-white'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        active ? 'text-black/75' : 'text-[#71717a]'
                      }`}
                    >
                      {counts[f.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-[#18181b] bg-[#080B0A] px-6 py-14 text-center">
              <p className="text-sm font-semibold text-white">No matching orders found</p>
              <p className="mt-1 text-xs text-[#71717a]">
                {orders.length === 0
                  ? 'Incoming client orders will appear here live.'
                  : 'Try clearing the search query or switching status filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const mapped = firebaseRecordToPastOrder(order);
                const lcMeta = getLifecycleDisplayMeta(mapped.lifecycle ?? 'Order Placed');
                const isBusy = busyOrderRef === order.orderRef;
                const isRejectOpen = rejectingRef === order.orderRef;

                return (
                  <article
                    key={order.orderRef}
                    className="rounded-2xl border border-[#18181b] bg-[#080B0A] p-4 sm:p-5 space-y-3.5"
                  >
                    {/* Order Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-[#00E676]">
                            #{order.orderRef}
                          </span>
                          <span className="font-mono text-[11px] text-[#71717a]">
                            {order.orderId}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${lcMeta.pillClasses}`}
                          >
                            {lcMeta.label}
                          </span>
                          {order.updatedBy && (
                            <span className="inline-flex items-center rounded-md border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-amber-200">
                              Updated by {order.updatedBy}
                            </span>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#71717a]">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{formatAuditTimestamp(order.createdAt)}</span>
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className="font-mono text-base font-extrabold text-[#00E676]">
                          {order.total}
                        </p>
                        {order.yourBudget && (
                          <p className="text-[10.5px] text-[#71717a]">{order.yourBudget}</p>
                        )}
                      </div>
                    </div>

                    {/* Client Meta */}
                    <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#18181b] bg-black p-3 text-xs sm:grid-cols-3">
                      <div className="truncate">
                        <span className="text-[#71717a]">Client: </span>
                        <span className="font-semibold text-white">{order.clientName}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-[#71717a]">Discord: </span>
                        <span className="font-mono text-[#00E676]">{order.discordHandle}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-[#71717a]">Contact: </span>
                        <span className="font-mono text-[#d4d4d8]">
                          {order.contact || order.discordHandle}
                        </span>
                      </div>
                    </div>

                    {/* Items */}
                    <div className="space-y-1.5 rounded-xl border border-[#18181b] bg-black/70 p-3">
                      {order.items.map((item, idx) => (
                        <div key={`${order.orderRef}-it-${idx}`} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#e4e4e7] truncate">
                              {item.title}{' '}
                              <span className="text-[#71717a]">×{item.quantity}</span>
                            </span>
                            <span className="font-mono font-semibold text-[#00E676] shrink-0">
                              {item.amountLabel}
                            </span>
                          </div>
                          {item.lineNote && (
                            <p className="border-l border-[#00E676]/40 pl-2 text-[11px] text-[#a1a1aa]">
                              {item.lineNote}
                            </p>
                          )}
                        </div>
                      ))}
                      {order.notes && (
                        <p className="mt-2 border-t border-[#18181b] pt-2 text-[11px] text-[#a1a1aa]">
                          <span className="font-semibold text-[#d4d4d8]">Client Notes: </span>
                          {order.notes}
                        </p>
                      )}
                    </div>

                    {/* Existing Rejection Reason Display */}
                    {order.status === 'rejected' && order.rejectionReason && (
                      <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs space-y-1">
                        <p className="font-semibold text-red-200">
                          Reason: {order.rejectionReason}
                        </p>
                        {order.rejectionNextSteps && (
                          <p className="text-red-300/90">
                            Next Steps: {order.rejectionNextSteps}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Strictly 4 Allowed Manager Actions */}
                    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleManagerAction(order, 'mark_seen')}
                        className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-2.5 text-[11px] sm:text-xs font-bold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>Mark Seen</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleManagerAction(order, 'claim')}
                        className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/45 bg-[#00E676]/12 px-2.5 text-[11px] sm:text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Accept / Claim</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleManagerAction(order, 'approve_start')}
                        className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/35 bg-black px-2.5 text-[11px] sm:text-xs font-bold text-[#00E676] hover:border-[#00E676] hover:bg-[#00E676]/15 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Rocket className="h-3.5 w-3.5 shrink-0" />
                        <span>Approve &amp; Start</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenReject(order.orderRef)}
                        className={`btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] sm:text-xs font-bold disabled:opacity-50 whitespace-nowrap ${
                          isRejectOpen
                            ? 'border-red-500 bg-red-600 text-white'
                            : 'border-red-500/45 bg-red-500/12 text-red-200 hover:bg-red-500/20'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Reject <span className="hidden sm:inline">(With Reason)</span>
                          <span className="sm:hidden">(Reason)</span>
                        </span>
                      </button>
                    </div>

                    {/* Inline Rejection Form */}
                    {isRejectOpen && (
                      <div className="nix-accordion-in space-y-3 rounded-xl border border-red-500/35 bg-black p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_REJECTION_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleApplyPreset(preset.id)}
                              className={`btn-tactile rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold ${
                                selectedPreset === preset.id
                                  ? 'border-red-500 bg-red-500/20 text-red-200'
                                  : 'border-[#27272a] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                              }`}
                            >
                              {preset.chipLabel}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-white">
                              Why (Reason) *
                            </label>
                            <textarea
                              rows={2}
                              value={rejectReason}
                              onChange={(e) => {
                                setRejectReason(e.target.value);
                                if (rejectFormError) setRejectFormError(null);
                              }}
                              placeholder="State the clear reason for rejection..."
                              className="w-full resize-none rounded-lg border border-[#27272a] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-red-500/60 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-white">
                              How / Next Steps *
                            </label>
                            <textarea
                              rows={2}
                              value={rejectNextSteps}
                              onChange={(e) => {
                                setRejectNextSteps(e.target.value);
                                if (rejectFormError) setRejectFormError(null);
                              }}
                              placeholder="Message @nixhil___ on Discord with updated details."
                              className="w-full resize-none rounded-lg border border-[#27272a] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00E676]/60 focus:outline-none"
                            />
                          </div>
                        </div>

                        {rejectFormError && (
                          <p className="text-[11px] font-medium text-red-300">
                            {rejectFormError}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingRef(null);
                              setRejectFormError(null);
                            }}
                            className="btn-tactile inline-flex h-9 items-center rounded-lg border border-[#27272a] bg-[#080B0A] px-3.5 text-xs font-semibold text-[#d4d4d8] hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConfirmReject(order)}
                            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" />
                            )}
                            <span>Confirm Reject</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
