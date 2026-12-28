import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  OTP_TTL_MS,
  generateNumericOtp,
  saveOwnerPin,
  sendOwnerSecurityOtp,
} from '../utils/ownerOtp';
import { appendAuditLog } from '../utils/auditLogs';

interface OtpPinResetFlowProps {
  compact?: boolean;
  onPinUpdated: (newPin: string) => void;
  onCancel?: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function OtpPinResetFlow({
  compact = false,
  onPinUpdated,
  onCancel,
}: OtpPinResetFlowProps) {
  // Active OTP stays strictly in component memory — never rendered or persisted
  const [activeOtp, setActiveOtp] = useState<{
    code: string;
    expiresAt: number;
  } | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSentNotice, setOtpSentNotice] = useState<string | null>(null);

  const [enteredOtp, setEnteredOtp] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [updatedSuccess, setUpdatedSuccess] = useState(false);

  useEffect(() => {
    if (!activeOtp) {
      setRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = activeOtp.expiresAt - Date.now();
      if (left <= 0) {
        setActiveOtp(null);
        setRemainingMs(0);
      } else {
        setRemainingMs(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeOtp]);

  const handleSendOtp = async () => {
    if (sendingOtp) return;
    setSendingOtp(true);
    setStatus(null);
    setUpdatedSuccess(false);
    setEnteredOtp('');

    const code = generateNumericOtp();
    const expiresAt = Date.now() + OTP_TTL_MS;
    setActiveOtp({ code, expiresAt });
    setRemainingMs(OTP_TTL_MS);

    try {
      const res = await sendOwnerSecurityOtp(code);
      appendAuditLog({
        category: 'SECURITY',
        type: 'OTP_SENT',
        headline: '2FA Security OTP Sent',
        subtitle: 'Owner (Admin) • Dispatched to private Telegram & Email (5-min expiry)',
        actor: 'Owner (Admin)',
        severity: 'warning',
        metadata: {
          telegram: res.telegramSent ? 'Sent' : 'Attempted',
          email: res.emailSent ? 'Sent' : 'Attempted',
          expiry: '5 minutes',
        },
      });
      if (res.telegramSent || res.emailSent) {
        setOtpSentNotice('6-digit OTP dispatched to your private Telegram & Email.');
      } else {
        setOtpSentNotice(
          'OTP dispatch attempted. Check your private Telegram & Email inbox.'
        );
      }
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyAndSave = () => {
    setStatus(null);
    setUpdatedSuccess(false);

    if (!activeOtp || Date.now() > activeOtp.expiresAt) {
      setActiveOtp(null);
      setStatus({
        type: 'err',
        text: 'No active OTP or code expired. Request a new OTP first.',
      });
      return;
    }

    const cleanCode = enteredOtp.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6 || cleanCode !== activeOtp.code) {
      setStatus({
        type: 'err',
        text: 'Invalid 6-digit OTP. Check your Telegram or Email code.',
      });
      return;
    }

    const cleanPin = newPin.trim();
    if (cleanPin.length < 4 || cleanPin.length > 16) {
      setStatus({
        type: 'err',
        text: 'New PIN / password must be 4–16 characters.',
      });
      return;
    }

    if (cleanPin !== confirmPin.trim()) {
      setStatus({
        type: 'err',
        text: 'New PIN and confirmation do not match.',
      });
      return;
    }

    saveOwnerPin(cleanPin);
    appendAuditLog({
      category: 'SECURITY',
      type: 'PIN_CHANGED',
      headline: 'Owner PIN Updated Securely',
      subtitle: 'Owner (Admin) • Verified via 2-Factor OTP reset flow',
      actor: 'Owner (Admin)',
      diffs: [
        {
          field: 'Owner Authorization PIN',
          before: 'Previous PIN',
          after: 'New PIN Saved',
        },
      ],
    });
    setActiveOtp(null);
    setEnteredOtp('');
    setNewPin('');
    setConfirmPin('');
    setOtpSentNotice(null);
    setUpdatedSuccess(true);
    setStatus({ type: 'ok', text: 'Owner PIN Updated Securely' });
    onPinUpdated(cleanPin);
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
      {/* Step 1: Send 6-Digit OTP */}
      <div className="rounded-xl border border-[#18181b] bg-black/70 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 text-[#00ff88] shrink-0" />
            <span className="text-xs font-semibold text-white truncate">
              Step 1: Private 2FA Verification
            </span>
          </div>
          {activeOtp && remainingMs > 0 && (
            <span className="font-mono tabular-nums text-[10px] font-semibold text-[#00ff88] shrink-0">
              {formatCountdown(remainingMs)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleSendOtp}
          disabled={sendingOtp}
          className="btn-tactile inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#00ff88]/45 bg-[#00ff88]/10 px-3 text-xs font-bold text-[#00ff88] hover:bg-[#00ff88] hover:text-black disabled:cursor-not-allowed disabled:opacity-60"
        >
          {sendingOtp ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Sending OTP...</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              <span>
                {activeOtp
                  ? 'Resend OTP to Telegram & Email'
                  : 'Send OTP to Telegram & Email'}
              </span>
            </>
          )}
        </button>

        {otpSentNotice && (
          <p className="text-[11px] leading-snug text-[#a1a1aa] text-center">
            {otpSentNotice}
          </p>
        )}
      </div>

      {/* Step 2: Verify OTP & Set New PIN */}
      <div className="space-y-2.5">
        <div>
          <label className="text-[11px] font-medium text-[#a1a1aa]">
            6-Digit OTP Code
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={enteredOtp}
            onChange={(e) => {
              setEnteredOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
              if (status?.type === 'err') setStatus(null);
            }}
            placeholder="000000"
            autoComplete="one-time-code"
            className="mt-1 h-10 w-full rounded-xl border border-[#18181b] bg-black px-3 text-center font-mono text-sm font-bold tracking-[0.4em] text-white placeholder-[#3f3f46] focus:border-[#00ff88]/70 focus:outline-none"
          />
        </div>

        <div className={compact ? 'space-y-2.5' : 'grid gap-2.5 sm:grid-cols-2'}>
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              New Owner PIN / Password
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="New PIN (4+ chars)"
              autoComplete="new-password"
              className="mt-1 h-10 w-full rounded-xl border border-[#18181b] bg-black px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-[#00ff88]/70 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              Confirm New PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="Confirm new PIN"
              autoComplete="new-password"
              className="mt-1 h-10 w-full rounded-xl border border-[#18181b] bg-black px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-[#00ff88]/70 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {updatedSuccess && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[#00ff88]/40 bg-[#00ff88]/12 px-3 py-2 text-xs font-bold text-[#00ff88]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Owner PIN Updated Securely</span>
        </div>
      )}

      {status?.type === 'err' && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] font-medium text-red-300">
          {status.text}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleVerifyAndSave}
          className="btn-tactile inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#00ff88] px-4 text-xs font-bold text-black hover:bg-[#19ff96]"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Verify OTP &amp; Save New PIN</span>
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="btn-tactile h-10 rounded-xl border border-[#18181b] bg-[#080808] px-3.5 text-xs font-medium text-[#a1a1aa] hover:text-white"
          >
            Back
          </button>
        )}
      </div>
    </div>
  );
}
