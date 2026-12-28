import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  PackageCheck,
  Pencil,
  RefreshCw,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyOrderDecisionWithSync,
  fetchOrderFromFirebase,
  fetchSecuritySettingsFromFirebase,
  firebaseRecordToPastOrder,
  pastOrderToFirebaseRecord,
  pushSecurityAlertLog,
  type FirebaseOrderRecord,
} from '../utils/firebaseSync';
import {
  PAST_ORDERS_STORAGE_KEY,
  QUICK_REJECTION_PRESETS,
  getLifecycleDisplayMeta,
  type OrderWorkflowAction,
  type PastOrder,
} from '../utils/orderTracking';
import { appendAuditLog, formatAuditTimestamp } from '../utils/auditLogs';
import {
  IDLE_AUTO_LOCK_MS,
  MAX_LOGIN_ATTEMPTS,
  clearLoginLockState,
  getLockoutRemainingMsFromState,
  readCachedSecuritySettings,
  readLoginLockState,
  recordFailedLoginAttempt,
  sanitizeTextInput,
  verifyPasswordAgainstHash,
} from '../utils/securityAuth';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';
import { EditOrderModal } from './EditOrderModal';

export type DeskIntent = 'claim' | 'reject' | 'manage';

interface QuickOrderDeskOverlayProps {
  orderRef: string | null;
  intent: DeskIntent;
  onClose: () => void;
  onOpenFullOrderDesk: () => void;
}

function findLocalOrderRecord(orderRef: string): FirebaseOrderRecord | null {
  try {
    const raw = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const cleanTarget = orderRef.replace(/^#/, '').trim().toLowerCase();
    const match = parsed.find(
      (o: PastOrder) => o?.orderRef?.replace(/^#/, '').trim().toLowerCase() === cleanTarget
    );
    return match ? pastOrderToFirebaseRecord(match) : null;
  } catch {
    return null;
  }
}

export function QuickOrderDeskOverlay({
  orderRef,
  intent,
  onClose,
  onOpenFullOrderDesk,
}: QuickOrderDeskOverlayProps) {
  const open = Boolean(orderRef && orderRef.trim());
  const { mounted, closing } = useAnimatedPresence(open, 280);

  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [pinErrorMsg, setPinErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [idleNotice, setIdleNotice] = useState<string | null>(null);
  const lastActiveRef = useRef<number>(Date.now());

  const [loadingOrder, setLoadingOrder] = useState(false);
  const [record, setRecord] = useState<FirebaseOrderRecord | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [selectedAction, setSelectedAction] = useState<OrderWorkflowAction>(
    intent === 'claim' ? 'claim' : intent === 'reject' ? 'reject' : 'claim'
  );
  const [showRejectForm, setShowRejectForm] = useState(intent === 'reject');
  const [selectedPreset, setSelectedPreset] = useState('custom');
  const [rejectReason, setRejectReason] = useState('');
  const [rejectHow, setRejectHow] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<FirebaseOrderRecord | null>(null);

  const syncLockout = () => {
    const secs = Math.ceil(getLockoutRemainingMsFromState(readLoginLockState('owner')) / 1000);
    setLockoutSec(secs);
    return secs;
  };

  useEffect(() => {
    if (!orderRef) return;
    setSelectedAction(intent === 'reject' ? 'reject' : 'claim');
    setShowRejectForm(intent === 'reject');
    setSyncedMessage(null);
    setFormError(null);
    setFetchError(null);
    syncLockout();
  }, [orderRef, intent]);

  useEffect(() => {
    if (!open || lockoutSec <= 0) return;
    const id = window.setInterval(() => {
      const next = syncLockout();
      if (next <= 0) setPinErrorMsg(null);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, lockoutSec]);

  // 30-minute idle auto-lock when unlocked
  useEffect(() => {
    if (!open || !unlocked) return;
    lastActiveRef.current = Date.now();
    const markActive = () => {
      lastActiveRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    const checkId = window.setInterval(() => {
      if (Date.now() - lastActiveRef.current >= IDLE_AUTO_LOCK_MS) {
        setUnlocked(false);
        setIdleNotice('Session auto-locked after 30 minutes of inactivity.');
      }
    }, 30_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(checkId);
    };
  }, [open, unlocked]);

  const loadOrderDetails = async (targetRef: string) => {
    setLoadingOrder(true);
    setFetchError(null);
    try {
      const cleanRef = targetRef.replace(/^#/, '').trim();
      const remote = await fetchOrderFromFirebase(cleanRef);
      if (remote) {
        setRecord(remote);
        return;
      }
      const localFallback = findLocalOrderRecord(cleanRef);
      if (localFallback) {
        setRecord(localFallback);
        return;
      }
      setRecord(null);
      setFetchError(`Order ${cleanRef} was not found in Firebase Realtime Database.`);
    } finally {
      setLoadingOrder(false);
    }
  };

  useEffect(() => {
    if (!open || !unlocked || !orderRef) return;
    void loadOrderDetails(orderRef);
  }, [open, unlocked, orderRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingRecord) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingRecord, onClose]);

  if (!mounted || !orderRef) return null;

  const isLocked = lockoutSec > 0;

  const handleLockAndExit = () => {
    setUnlocked(false);
    setPasswordInput('');
    setPinErrorMsg(null);
    onClose();
  };

  const handlePasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (verifying || syncLockout() > 0) return;

    const cleaned = passwordInput.trim();
    if (!cleaned) {
      setPinErrorMsg('Enter your Owner Master Password.');
      return;
    }

    setVerifying(true);
    setPinErrorMsg(null);
    try {
      const settings = await fetchSecuritySettingsFromFirebase().catch(() =>
        readCachedSecuritySettings()
      );
      const valid = await verifyPasswordAgainstHash(cleaned, settings.ownerPassHash);

      if (valid) {
        clearLoginLockState('owner');
        setLockoutSec(0);
        setPasswordInput('');
        setIdleNotice(null);
        lastActiveRef.current = Date.now();
        appendAuditLog({
          category: 'SECURITY',
          type: 'ADMIN_UNLOCK',
          headline: 'Quick Order Desk Unlocked',
          subtitle: `Owner (Admin) • Authorized SHA-256 access for #${orderRef}`,
          actor: 'Owner (Admin)',
        });
        setUnlocked(true);
        return;
      }

      const result = recordFailedLoginAttempt('owner');
      const remaining = result.remainingSec;
      setPasswordInput('');
      setShakeKey((k) => k + 1);

      if (result.triggeredLockout || remaining > 0) {
        setLockoutSec(remaining || 60);
        setPinErrorMsg(`Too many failed attempts. Locked for ${remaining || 60}s.`);
        void pushSecurityAlertLog({
          type: 'LOGIN_LOCKOUT',
          badgeLabel: '🚨 SECURITY ALERT',
          headline: 'Failed Login Lockout • Quick Order Desk',
          subtitle: `Locked for 60s after ${MAX_LOGIN_ATTEMPTS} failed password attempts on ?deskOrder=${orderRef}.`,
          actor: 'Unknown Visitor',
          deviceLabel: 'Quick Order Desk Gate',
          severity: 'danger',
        });
      } else {
        const left = Math.max(0, MAX_LOGIN_ATTEMPTS - result.next.failedAttempts);
        setPinErrorMsg(`Incorrect password. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`);
        appendAuditLog({
          category: 'SECURITY',
          type: 'PIN_FAILED',
          headline: 'Quick Desk Failed Password',
          subtitle: `Unauthorized attempt on ?deskOrder=${orderRef} (${left} remaining)`,
          actor: 'Unknown Visitor',
          severity: 'danger',
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    setFormError(null);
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

  const executeDecision = async (actionToRun: OrderWorkflowAction) => {
    if (!record || submitting) return;
    setFormError(null);

    let reason = '';
    let how = '';
    if (actionToRun === 'reject') {
      reason = sanitizeTextInput(rejectReason, 400);
      if (!reason) {
        setFormError('Please select a preset chip or enter the rejection reason.');
        return;
      }
      how =
        sanitizeTextInput(rejectHow, 400) ||
        'Message @nixhil___ on Discord with full details to resubmit.';
    }

    setSubmitting(true);
    try {
      const { updatedRecord } = await applyOrderDecisionWithSync(record, actionToRun, {
        reason,
        reviewNote: how,
        nextSteps: how,
        actor: 'Telegram Desk',
        role: 'owner',
      });
      setRecord(updatedRecord);
      setSyncedMessage('Updated & Synced Live ✓');
      setShowRejectForm(actionToRun === 'reject');
    } finally {
      setSubmitting(false);
    }
  };

  const pastMapped = record ? firebaseRecordToPastOrder(record) : null;
  const lcMeta = pastMapped ? getLifecycleDisplayMeta(pastMapped.lifecycle ?? 'Order Placed') : null;

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-3 sm:p-5 overflow-y-auto`}
      role="dialog"
      aria-modal="true"
      aria-label="Nix Network Quick Order Desk"
      onClick={onClose}
    >
      <div
        key={!unlocked ? shakeKey : 'desk-body'}
        onClick={(e) => e.stopPropagation()}
        className={`relative my-auto w-full rounded-2xl border border-[#00E676]/35 bg-[#080B0A] shadow-2xl overflow-hidden ${
          !unlocked ? 'max-w-[370px]' : 'max-w-[540px]'
        } ${
          closing
            ? 'nix-modal-out'
            : !unlocked && (isLocked || pinErrorMsg)
            ? 'pin-shake border-red-500/60'
            : 'nix-modal-in'
        }`}
      >
        {/* Top Executive Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#18181b] bg-black px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00E676]/35 bg-[#00E676]/12 text-[#00E676] shrink-0">
              {unlocked ? (
                <ShieldCheck className="h-4.5 w-4.5" />
              ) : isLocked ? (
                <ShieldAlert className="h-4.5 w-4.5 text-red-400" />
              ) : (
                <Lock className="h-4.5 w-4.5" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                {unlocked ? `Quick Order Desk • #${orderRef}` : 'Protected Order Desk'}
              </h2>
              <p className="font-mono text-[10px] tracking-[0.1em] text-[#00E676] uppercase truncate">
                {unlocked
                  ? 'Owner Live Action Console'
                  : 'Owner Master Password Required'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unlocked && (
              <button
                type="button"
                onClick={handleLockAndExit}
                title="Lock & Exit"
                className="btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 text-[11px] font-bold text-red-300 hover:bg-red-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Quick Order Desk"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-[#080B0A] text-[#71717a] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* STEP 1: MASTER PASSWORD GATE (ZERO RECOVERY UI) */}
        {!unlocked ? (
          <form onSubmit={handlePasswordSubmit} className="p-5 space-y-4" autoComplete="off">
            <div className="rounded-xl border border-[#18181b] bg-black/80 p-3.5 text-center space-y-1">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#71717a]">
                Target Order
              </p>
              <p className="font-mono text-sm font-extrabold text-[#00E676]">
                #{orderRef}
              </p>
              <p className="text-[11px] text-[#a1a1aa]">
                Intent:{' '}
                <span className="font-semibold text-white capitalize">{intent}</span>
              </p>
            </div>

            {idleNotice && !isLocked && (
              <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] font-medium text-amber-200">
                {idleNotice}
              </p>
            )}

            <div>
              <label className="block text-[11px] font-medium text-[#a1a1aa] mb-1.5 text-center">
                Enter Owner Master Password
              </label>
              <input
                type="password"
                disabled={isLocked || verifying}
                autoFocus={!isLocked}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (pinErrorMsg) setPinErrorMsg(null);
                }}
                placeholder={isLocked ? `Locked (${lockoutSec}s)` : 'Master Password'}
                className={`h-12 w-full rounded-xl border bg-black px-4 text-center font-mono text-base tracking-[0.2em] text-white placeholder-[#52525b] placeholder:text-xs placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 disabled:opacity-50 ${
                  isLocked || pinErrorMsg
                    ? 'border-red-500/60 focus:border-red-500 focus:ring-red-500/20'
                    : 'border-[#18181b] focus:border-[#00E676]/70 focus:ring-[#00E676]/20'
                }`}
              />
              {isLocked ? (
                <p className="mt-2 text-center font-mono text-[11px] font-semibold text-red-400">
                  Too many failed attempts. Retry in {lockoutSec}s.
                </p>
              ) : (
                pinErrorMsg && (
                  <p className="mt-2 text-center text-[11px] font-medium text-red-400">
                    {pinErrorMsg}
                  </p>
                )
              )}
            </div>

            <button
              type="submit"
              disabled={isLocked || verifying}
              className="btn-tactile inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00E676] text-xs font-bold text-black hover:bg-[#19ff96] disabled:opacity-50"
            >
              {verifying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : isLocked ? (
                <span>Locked ({lockoutSec}s)</span>
              ) : (
                <>
                  <span>Unlock</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* STEP 2: DIRECT ORDER ACTION VIEW */
          <div className="p-5 space-y-4">
            {loadingOrder ? (
              <div className="py-10 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#00E676]" />
                <p className="mt-3 text-xs text-[#a1a1aa]">
                  Fetching live order #{orderRef} from Firebase…
                </p>
              </div>
            ) : fetchError || !record ? (
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-center space-y-3">
                <p className="text-xs font-semibold text-red-300">
                  {fetchError || 'Could not load order record.'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadOrderDetails(orderRef)}
                    className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-black px-3 text-xs font-semibold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={onOpenFullOrderDesk}
                    className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00E676] px-3 text-xs font-bold text-black"
                  >
                    Open Full Order Desk
                  </button>
                </div>
              </div>
            ) : (
              <>
                {syncedMessage && (
                  <div className="nix-accordion-in flex items-center justify-between gap-2 rounded-xl border border-[#00E676]/50 bg-[#00E676]/15 px-3.5 py-2.5 text-xs font-bold text-[#00E676]">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{syncedMessage}</span>
                    </span>
                    {lcMeta && (
                      <span className="font-mono text-[10px] uppercase">
                        {lcMeta.label}
                      </span>
                    )}
                  </div>
                )}

                {/* Order Snapshot Card */}
                <div className="rounded-xl border border-[#18181b] bg-black p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#00E676]">
                          #{record.orderRef}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717a]">
                          {record.orderId}
                        </span>
                        {lcMeta && (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${lcMeta.pillClasses}`}
                          >
                            {lcMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex items-center gap-1 font-mono text-[10px] text-[#71717a]">
                        <Clock className="h-3 w-3" />
                        {formatAuditTimestamp(record.createdAt)}
                        {record.updatedBy ? ` • By ${record.updatedBy}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-extrabold text-[#00E676]">
                        {record.total}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRecord(record)}
                        className="btn-tactile inline-flex h-7 items-center gap-1 rounded-lg border border-[#00E676]/55 bg-[#00E676]/12 px-2.5 text-[10.5px] font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px] border-t border-[#18181b] pt-2.5">
                    <div>
                      <span className="text-[#71717a]">Client: </span>
                      <span className="font-semibold text-white">{record.clientName}</span>
                    </div>
                    <div>
                      <span className="text-[#71717a]">Discord: </span>
                      <span className="font-mono text-[#00E676]">{record.discordHandle}</span>
                    </div>
                    <div className="truncate">
                      <span className="text-[#71717a]">Contact: </span>
                      <span className="font-mono text-[#d4d4d8]">
                        {record.contact || record.discordHandle}
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-[#18181b] pt-2 space-y-1">
                    {record.items.map((item, i) => (
                      <div key={i} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[#e4e4e7] truncate">
                            {item.title} <span className="text-[#71717a]">×{item.quantity}</span>
                          </span>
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

                  {record.ownerNote && (
                    <div className="rounded-lg border border-[#00E676]/30 bg-[#00E676]/[0.06] px-2.5 py-1.5 text-[11px] text-[#e4e4e7]">
                      <span className="font-mono text-[9.5px] font-bold uppercase text-[#00E676] mr-1.5">
                        Owner Note ({record.timerHours}h):
                      </span>
                      <span>{record.ownerNote}</span>
                    </div>
                  )}
                </div>

                {/* Action Intent / Selector Buttons */}
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#71717a]">
                    Select Decision Action
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedAction('mark_seen');
                        setShowRejectForm(false);
                        void executeDecision('mark_seen');
                      }}
                      className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      <span>Mark Seen</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedAction('claim');
                        setShowRejectForm(false);
                        void executeDecision('claim');
                      }}
                      className={`btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold disabled:opacity-50 ${
                        selectedAction === 'claim' && !showRejectForm
                          ? 'border-[#00E676] bg-[#00E676] text-black'
                          : 'border-[#00E676]/45 bg-[#00E676]/12 text-[#00E676] hover:bg-[#00E676] hover:text-black'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Accept / Claim</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedAction('approve_start');
                        setShowRejectForm(false);
                        void executeDecision('approve_start');
                      }}
                      className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/35 bg-black px-3 text-xs font-bold text-[#00E676] hover:border-[#00E676] hover:bg-[#00E676]/15 disabled:opacity-50"
                    >
                      <Rocket className="h-3.5 w-3.5 shrink-0" />
                      <span>Approve &amp; Start</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedAction('reject');
                        setShowRejectForm(true);
                        setFormError(null);
                      }}
                      className={`btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold disabled:opacity-50 ${
                        showRejectForm
                          ? 'border-red-500 bg-red-600 text-white'
                          : 'border-red-500/45 bg-red-500/12 text-red-300 hover:bg-red-500/20'
                      }`}
                    >
                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Reject Order</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedAction('deliver');
                        setShowRejectForm(false);
                        void executeDecision('deliver');
                      }}
                      className="btn-tactile col-span-2 sm:col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3 text-xs font-bold text-white hover:border-[#00E676]/60 hover:text-[#00E676] disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Mark Delivered / Reached</span>
                    </button>
                  </div>
                </div>

                {/* Inline Rejection Reason + Next Steps Form */}
                {showRejectForm && (
                  <div className="nix-accordion-in rounded-xl border border-red-500/35 bg-black p-4 space-y-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#71717a] mb-1.5">
                        Quick Reason Chips
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_REJECTION_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleApplyPreset(preset.id)}
                            className={`btn-tactile rounded-full border px-2.5 py-1 text-[10.5px] font-semibold ${
                              selectedPreset === preset.id
                                ? 'border-red-500 bg-red-500/20 text-red-200'
                                : 'border-[#27272a] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                            }`}
                          >
                            {preset.chipLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-white mb-1">
                        Why (Exact Reason Shown to Client) *
                      </label>
                      <textarea
                        rows={2}
                        value={rejectReason}
                        onChange={(e) => {
                          setRejectReason(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="State the clear reason for rejection..."
                        className="w-full resize-none rounded-lg border border-[#27272a] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-red-500/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-white mb-1">
                        How / Next Steps
                      </label>
                      <textarea
                        rows={2}
                        value={rejectHow}
                        onChange={(e) => setRejectHow(e.target.value)}
                        placeholder="Message @nixhil___ on Discord to resolve and re-apply."
                        className="w-full resize-none rounded-lg border border-[#27272a] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00E676]/60 focus:outline-none"
                      />
                    </div>

                    {formError && (
                      <p className="text-[11px] font-medium text-red-300">{formError}</p>
                    )}

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void executeDecision('reject')}
                      className="btn-tactile inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Confirm Reject &amp; Sync Live</span>
                    </button>
                  </div>
                )}

                {/* Footer Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#18181b]">
                  <button
                    type="button"
                    onClick={onOpenFullOrderDesk}
                    className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#00E676]/40 bg-[#00E676]/10 px-3.5 text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Full Order Desk</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-tactile inline-flex h-9 items-center rounded-xl border border-[#27272a] bg-black px-4 text-xs font-semibold text-[#d4d4d8] hover:text-white"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <EditOrderModal
        record={editingRecord}
        actor="Telegram Desk"
        onClose={() => setEditingRecord(null)}
        onSaved={(updated) => {
          setRecord(updated);
          setSyncedMessage('Updated & Synced Live ✓');
        }}
      />
    </div>
  );
}
