import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Lock, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import {
  fetchSecuritySettingsFromFirebase,
  pushSecurityAlertLog,
  subscribeSecuritySettingsLive,
} from '../utils/firebaseSync';
import {
  MAX_LOGIN_ATTEMPTS,
  clearLoginLockState,
  getLockoutRemainingMsFromState,
  readCachedSecuritySettings,
  readLoginLockState,
  recordFailedLoginAttempt,
  saveManagerSession,
  verifyPasswordAgainstHash,
  type SecuritySettingsRecord,
} from '../utils/securityAuth';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface ManagerLoginModalProps {
  open: boolean;
  onClose: () => void;
  onUnlock: (sessionVersion: number) => void;
  /** Optional message shown after forced logout, kill-switch, or idle timeout */
  noticeMessage?: string | null;
}

export function ManagerLoginModal({
  open,
  onClose,
  onUnlock,
  noticeMessage,
}: ManagerLoginModalProps) {
  const [passwordInput, setPasswordInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettingsRecord>(() =>
    readCachedSecuritySettings()
  );
  const inputRef = useRef<HTMLInputElement | null>(null);

  const syncLockout = () => {
    const secs = Math.ceil(getLockoutRemainingMsFromState(readLoginLockState('manager')) / 1000);
    setLockoutSec(secs);
    return secs;
  };

  useEffect(() => {
    if (!open) return;
    setPasswordInput('');
    setErrorMsg(null);
    setVerifying(false);
    const secs = syncLockout();
    const unsub = subscribeSecuritySettingsLive((latest) => {
      setSecuritySettings(latest);
    });
    const timer = window.setTimeout(() => {
      if (secs <= 0 && securitySettings.managerEnabled) {
        inputRef.current?.focus();
      }
    }, 45);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unsub();
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const isDisabledByOwner = !securitySettings.managerEnabled;
  const isLocked = lockoutSec > 0;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (verifying || isDisabledByOwner) return;
    if (syncLockout() > 0) return;

    const cleaned = passwordInput.trim();
    if (!cleaned) {
      setErrorMsg('Enter your manager password.');
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    try {
      const latest = await fetchSecuritySettingsFromFirebase().catch(() =>
        readCachedSecuritySettings()
      );
      setSecuritySettings(latest);

      if (!latest.managerEnabled) {
        setPasswordInput('');
        setErrorMsg('Manager access has been disabled by the Owner.');
        return;
      }

      const valid = await verifyPasswordAgainstHash(cleaned, latest.managerPassHash);
      if (valid) {
        clearLoginLockState('manager');
        saveManagerSession(latest.managerSessionVersion);
        setPasswordInput('');
        setErrorMsg(null);
        setLockoutSec(0);
        void pushSecurityAlertLog({
          type: 'MANAGER_UNLOCK',
          badgeLabel: '🛡️ MANAGER ACTION',
          headline: 'Manager Order Desk Unlocked',
          subtitle: `Staff manager session opened (Session v${latest.managerSessionVersion}).`,
          actor: 'Manager',
          deviceLabel: 'Manager Order Desk',
          severity: 'normal',
        });
        onUnlock(latest.managerSessionVersion);
        return;
      }

      const result = recordFailedLoginAttempt('manager');
      const remaining = result.remainingSec;
      setPasswordInput('');
      setShakeKey((k) => k + 1);

      if (result.triggeredLockout || remaining > 0) {
        setLockoutSec(remaining || 60);
        setErrorMsg(`Too many failed attempts. Locked for ${remaining || 60}s.`);
        void pushSecurityAlertLog({
          type: 'LOGIN_LOCKOUT',
          badgeLabel: '🚨 SECURITY ALERT',
          headline: 'Failed Login Lockout • Manager Desk',
          subtitle: `Manager login locked for 60 seconds after ${MAX_LOGIN_ATTEMPTS} failed attempts.`,
          actor: 'Unknown Visitor',
          deviceLabel: 'Manager Order Desk Gate',
          severity: 'danger',
        });
      } else {
        const left = Math.max(0, MAX_LOGIN_ATTEMPTS - result.next.failedAttempts);
        setErrorMsg(`Incorrect password. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`);
        void pushSecurityAlertLog({
          type: 'PIN_FAILED',
          badgeLabel: '🚨 SECURITY ALERT',
          headline: 'Failed Manager Password Attempt',
          subtitle: `Unauthorized manager desk attempt (${left} remaining before lockout).`,
          actor: 'Unknown Visitor',
          deviceLabel: 'Manager Order Desk Gate',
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
      } fixed inset-0 z-[72] flex items-center justify-center bg-black/90 p-4`}
      role="dialog"
      aria-modal="true"
      aria-label="Manager Order Desk login"
      onClick={onClose}
    >
      <div
        key={shakeKey}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[360px] rounded-2xl border bg-[#080B0A] p-6 shadow-2xl ${
          closing
            ? 'nix-modal-out border-[#18181b]'
            : isDisabledByOwner || isLocked || errorMsg
            ? 'pin-shake border-red-500/55'
            : 'nix-modal-in border-[#00E676]/35'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="btn-tactile absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#71717a] hover:border-[#27272a] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors ${
              isDisabledByOwner || isLocked || errorMsg
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-[#00E676]/35 bg-[#00E676]/12 text-[#00E676]'
            }`}
          >
            {isDisabledByOwner || isLocked ? (
              <ShieldAlert className="h-5 w-5" />
            ) : (
              <ShieldCheck className="h-5 w-5" />
            )}
          </div>

          <h2 className="mt-4 text-base font-bold tracking-tight text-white">
            Manager Order Desk
          </h2>
          <p className="mt-1 text-xs text-[#71717a]">
            Restricted staff triage console.
          </p>
        </div>

        {isDisabledByOwner ? (
          <div className="mt-5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-center space-y-2">
            <Lock className="mx-auto h-5 w-5 text-red-400" />
            <p className="text-xs font-semibold text-red-200">
              Manager access has been disabled by the Owner.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile mt-2 inline-flex h-9 items-center justify-center rounded-lg border border-[#27272a] bg-black px-4 text-xs font-semibold text-white hover:bg-[#111]"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-3" autoComplete="off">
            {noticeMessage && !isLocked && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] font-medium text-amber-200">
                {noticeMessage}
              </div>
            )}

            <input
              ref={inputRef}
              type="password"
              disabled={isLocked || verifying}
              value={passwordInput}
              onChange={(e) => {
                setPasswordInput(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={isLocked ? `Locked (${lockoutSec}s)` : 'Manager Password'}
              aria-label="Manager Password"
              className={`h-12 w-full rounded-xl border bg-black px-4 text-center font-mono text-base tracking-[0.2em] text-white placeholder-[#52525b] placeholder:text-xs placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 transition-all disabled:opacity-50 ${
                isLocked || errorMsg
                  ? 'border-red-500/60 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-[#18181b] focus:border-[#00E676]/70 focus:ring-[#00E676]/20'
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
              className="btn-tactile inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00E676] text-sm font-bold text-black hover:bg-[#19ff96] disabled:opacity-50"
            >
              {verifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : isLocked ? (
                <span>Locked ({lockoutSec}s)</span>
              ) : (
                <span>Unlock Manager Desk</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
