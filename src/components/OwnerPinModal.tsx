import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Lock, ShieldAlert, X } from 'lucide-react';
import { appendAuditLog } from '../utils/auditLogs';
import {
  fetchSecuritySettingsFromFirebase,
  pushSecurityAlertLog,
} from '../utils/firebaseSync';
import {
  MAX_LOGIN_ATTEMPTS,
  clearLoginLockState,
  getLockoutRemainingMsFromState,
  readCachedSecuritySettings,
  readLoginLockState,
  recordFailedLoginAttempt,
  verifyPasswordAgainstHash,
} from '../utils/securityAuth';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface OwnerPinModalProps {
  open: boolean;
  onClose: () => void;
  onUnlock: () => void;
  /** Optional notice shown when auto-locked by inactivity */
  noticeMessage?: string | null;
}

export function OwnerPinModal({
  open,
  onClose,
  onUnlock,
  noticeMessage,
}: OwnerPinModalProps) {
  const [passwordInput, setPasswordInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [lockoutSec, setLockoutSec] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const syncLockout = () => {
    const remainingMs = getLockoutRemainingMsFromState(readLoginLockState('owner'));
    const secs = Math.ceil(remainingMs / 1000);
    setLockoutSec(secs);
    return secs;
  };

  useEffect(() => {
    if (!open) return;
    setPasswordInput('');
    setErrorMsg(null);
    setVerifying(false);
    const secs = syncLockout();
    const focusTimer = window.setTimeout(() => {
      if (secs <= 0) inputRef.current?.focus();
    }, 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || lockoutSec <= 0) return;
    const id = window.setInterval(() => {
      const next = syncLockout();
      if (next <= 0) {
        setErrorMsg(null);
        window.setTimeout(() => inputRef.current?.focus(), 40);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, lockoutSec]);

  const { mounted, closing } = useAnimatedPresence(open, 260);
  if (!mounted) return null;

  const isLocked = lockoutSec > 0;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (verifying) return;
    if (syncLockout() > 0) return;

    const cleaned = passwordInput.trim();
    if (!cleaned) {
      setErrorMsg('Enter your password to continue.');
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    try {
      const settings = await fetchSecuritySettingsFromFirebase().catch(() =>
        readCachedSecuritySettings()
      );
      const valid = await verifyPasswordAgainstHash(cleaned, settings.ownerPassHash);

      if (valid) {
        clearLoginLockState('owner');
        setLockoutSec(0);
        setPasswordInput('');
        setErrorMsg(null);
        appendAuditLog({
          category: 'SECURITY',
          type: 'ADMIN_UNLOCK',
          headline: 'Owner Studio Unlocked',
          subtitle: 'Owner (Admin) • Master password verified via SHA-256',
          actor: 'Owner (Admin)',
        });
        onUnlock();
        return;
      }

      const result = recordFailedLoginAttempt('owner');
      const remaining = result.remainingSec;
      setPasswordInput('');
      setShakeKey((k) => k + 1);

      if (result.triggeredLockout || remaining > 0) {
        setLockoutSec(remaining || 60);
        setErrorMsg(`Too many failed attempts. Locked for ${remaining || 60}s.`);
        void pushSecurityAlertLog({
          type: 'LOGIN_LOCKOUT',
          badgeLabel: '🚨 SECURITY ALERT',
          headline: 'Failed Login Lockout • Owner Studio',
          subtitle: `Login locked for 60 seconds after ${MAX_LOGIN_ATTEMPTS} consecutive failed password attempts.`,
          actor: 'Unknown Visitor',
          deviceLabel: 'Owner Studio Gate',
          severity: 'danger',
        });
      } else {
        const left = Math.max(0, MAX_LOGIN_ATTEMPTS - result.next.failedAttempts);
        setErrorMsg(`Incorrect password. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`);
        appendAuditLog({
          category: 'SECURITY',
          type: 'PIN_FAILED',
          headline: 'Failed Owner Password Attempt',
          subtitle: `Unauthorized attempt • ${left} attempts remaining before lockout`,
          actor: 'Unknown Visitor',
          severity: 'danger',
        });
        window.setTimeout(() => inputRef.current?.focus(), 40);
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4`}
      role="dialog"
      aria-modal="true"
      aria-label="Owner access"
      onClick={onClose}
    >
      <div
        key={shakeKey}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[340px] rounded-2xl border bg-[#080B0A] p-6 shadow-2xl ${
          closing
            ? 'nix-modal-out border-[#18181b]'
            : isLocked || errorMsg
            ? 'pin-shake border-red-500/60'
            : 'nix-modal-in border-[#18181b]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="btn-tactile absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-[#080808] text-[#71717a] hover:border-[#27272a] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors ${
              isLocked || errorMsg
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-[#00ff88]/30 bg-[#00ff88]/10 text-[#00ff88]'
            }`}
          >
            {isLocked ? <ShieldAlert className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>

          <h2 className="mt-4 text-base font-bold tracking-tight text-white">
            Studio Access
          </h2>
          <p className="mt-1 text-xs text-[#71717a]">
            Enter master password to continue.
          </p>
        </div>

        {noticeMessage && !isLocked && (
          <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] font-medium text-amber-200">
            {noticeMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3" autoComplete="off">
          <input
            ref={inputRef}
            type="password"
            disabled={isLocked || verifying}
            value={passwordInput}
            onChange={(e) => {
              setPasswordInput(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={isLocked ? `Locked (${lockoutSec}s)` : 'Master Password'}
            aria-label="Owner Master Password"
            className={`h-12 w-full rounded-xl border bg-[#080808] px-4 text-center font-mono text-base tracking-[0.2em] text-white placeholder-[#52525b] placeholder:text-xs placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 transition-all disabled:opacity-50 ${
              isLocked || errorMsg
                ? 'border-red-500/60 focus:border-red-500 focus:ring-red-500/20'
                : 'border-[#18181b] focus:border-[#00ff88]/70 focus:ring-[#00ff88]/20'
            }`}
          />

          {isLocked ? (
            <p className="text-center font-mono text-[11px] font-semibold text-red-400">
              Too many failed attempts. Retry in {lockoutSec}s.
            </p>
          ) : (
            errorMsg && (
              <p className="text-center text-[11px] font-medium text-red-400">
                {errorMsg}
              </p>
            )
          )}

          <button
            type="submit"
            disabled={isLocked || verifying}
            className="btn-tactile inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00ff88] text-sm font-bold text-black hover:bg-[#19ff96] disabled:opacity-50"
          >
            {verifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Verifying…</span>
              </>
            ) : isLocked ? (
              <span>Locked ({lockoutSec}s)</span>
            ) : (
              <span>Unlock</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
