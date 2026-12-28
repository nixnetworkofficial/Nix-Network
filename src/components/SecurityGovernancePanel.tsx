import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import {
  patchSecuritySettingsInFirebase,
  pushSecurityAlertLog,
  subscribeSecuritySettingsLive,
} from '../utils/firebaseSync';
import {
  OWNER_OTP_EXPIRY_MS,
  OWNER_OTP_LOCKOUT_MS,
  OWNER_OTP_MAX_ATTEMPTS,
  OWNER_OTP_RESEND_COOLDOWN_MS,
  formatMmSs,
  generateCryptographicOtp,
  readCachedSecuritySettings,
  sha256Hex,
  verifyPasswordAgainstHash,
  type SecuritySettingsRecord,
} from '../utils/securityAuth';
import { getActiveTelegramConfig } from '../utils/studioCms';

export interface SecurityGovernancePanelProps {
  telegramBotToken?: string;
  telegramChatId?: string;
}

export function SecurityGovernancePanel(props: SecurityGovernancePanelProps) {
  const [settings, setSettings] = useState<SecuritySettingsRecord>(() =>
    readCachedSecuritySettings()
  );
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'live' | 'polling' | 'offline'>(
    'connecting'
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manager password update state
  const [newMgrPass, setNewMgrPass] = useState('');
  const [confirmMgrPass, setConfirmMgrPass] = useState('');

  // Owner master password update state
  const [currentOwnerPass, setCurrentOwnerPass] = useState('');
  const [newOwnerPass, setNewOwnerPass] = useState('');
  const [confirmOwnerPass, setConfirmOwnerPass] = useState('');

  // Telegram 2FA OTP state (strictly in-memory — zero persistence or console leakage)
  const [otpInput, setOtpInput] = useState('');
  const activeOtpRef = useRef<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [resendCooldownUntil, setResendCooldownUntil] = useState<number | null>(null);
  const [failedOtpAttempts, setFailedOtpAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [now, setNow] = useState<number>(Date.now());

  useEffect(() => {
    return subscribeSecuritySettingsLive(
      (latest) => setSettings(latest),
      (status) => setSyncStatus(status)
    );
  }, []);

  // Live 1-second interval timer for OTP expiry, resend cooldown & lockout
  useEffect(() => {
    const hasActiveCountdown =
      Boolean(otpExpiresAt && Date.now() < otpExpiresAt) ||
      Boolean(resendCooldownUntil && Date.now() < resendCooldownUntil) ||
      Boolean(lockoutUntil && Date.now() < lockoutUntil);

    if (!hasActiveCountdown) return;

    const timer = window.setInterval(() => {
      const cur = Date.now();
      setNow(cur);
      if (otpExpiresAt && cur >= otpExpiresAt && activeOtpRef.current) {
        activeOtpRef.current = null;
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [otpExpiresAt, resendCooldownUntil, lockoutUntil]);

  const flash = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  };

  const isLockoutActive = Boolean(lockoutUntil && now < lockoutUntil);
  const lockoutSecondsLeft = isLockoutActive ? Math.ceil((lockoutUntil! - now) / 1000) : 0;

  const isOtpActive = Boolean(otpExpiresAt && now < otpExpiresAt && activeOtpRef.current);
  const otpSecondsLeft = isOtpActive ? Math.ceil((otpExpiresAt! - now) / 1000) : 0;

  const isResendCoolingDown = Boolean(resendCooldownUntil && now < resendCooldownUntil);
  const resendSecondsLeft = isResendCoolingDown ? Math.ceil((resendCooldownUntil! - now) / 1000) : 0;

  const handleToggleManagerAccess = async () => {
    if (busyKey) return;
    const nextEnabled = !settings.managerEnabled;
    const nextVersion = nextEnabled
      ? settings.managerSessionVersion
      : settings.managerSessionVersion + 1;
    setBusyKey('toggle');
    try {
      const updated = await patchSecuritySettingsInFirebase({
        managerEnabled: nextEnabled,
        managerSessionVersion: nextVersion,
        updatedBy: 'Owner (Admin)',
      });
      setSettings(updated);
      await pushSecurityAlertLog({
        type: nextEnabled ? 'MANAGER_ACCESS_ENABLED' : 'MANAGER_ACCESS_DISABLED',
        badgeLabel: nextEnabled ? '🛡️ SECURITY UPDATED' : '🔒 MANAGER ACCESS DISABLED',
        headline: nextEnabled
          ? 'Manager Desk Access Enabled'
          : 'Manager Desk Access Disabled',
        subtitle: nextEnabled
          ? 'Owner re-enabled staff access to Manager Order Desk.'
          : `Instant kill-switch triggered • Active manager sessions revoked (v${nextVersion}).`,
        actor: 'Owner (Admin)',
        deviceLabel: 'Owner Studio • Security',
        severity: nextEnabled ? 'normal' : 'warning',
      });
      flash(
        'ok',
        nextEnabled
          ? 'Manager Desk access enabled.'
          : 'Manager Desk disabled & all active sessions terminated.'
      );
    } catch {
      flash('err', 'Failed to update Manager access status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeSessions = async () => {
    if (busyKey) return;
    const nextVersion = settings.managerSessionVersion + 1;
    setBusyKey('revoke');
    try {
      const updated = await patchSecuritySettingsInFirebase({
        managerSessionVersion: nextVersion,
        updatedBy: 'Owner (Admin)',
      });
      setSettings(updated);
      await pushSecurityAlertLog({
        type: 'MANAGER_SESSIONS_REVOKED',
        badgeLabel: '🔒 SESSIONS REVOKED',
        headline: `Active Manager Sessions Revoked (v${nextVersion})`,
        subtitle: 'Owner forced sign-out on all logged-in Manager Order Desk devices.',
        actor: 'Owner (Admin)',
        deviceLabel: 'Owner Studio • Security',
        severity: 'warning',
      });
      flash('ok', `All active Manager sessions revoked (Session v${nextVersion}).`);
    } catch {
      flash('err', 'Failed to revoke Manager sessions.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateManagerPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busyKey) return;
    const p1 = newMgrPass.trim();
    const p2 = confirmMgrPass.trim();
    if (p1.length < 4) {
      flash('err', 'New manager password must be at least 4 characters.');
      return;
    }
    if (p1 !== p2) {
      flash('err', 'Manager passwords do not match.');
      return;
    }
    setBusyKey('mgr_pass');
    try {
      const nextHash = await sha256Hex(p1);
      const nextVersion = settings.managerSessionVersion + 1;
      const updated = await patchSecuritySettingsInFirebase({
        managerPassHash: nextHash,
        managerSessionVersion: nextVersion,
        updatedBy: 'Owner (Admin)',
      });
      setSettings(updated);
      setNewMgrPass('');
      setConfirmMgrPass('');
      await pushSecurityAlertLog({
        type: 'MANAGER_PASSWORD_CHANGED',
        badgeLabel: '🔑 SECURITY UPDATED',
        headline: 'Manager Password Rotated',
        subtitle: `Old password invalidated & active manager sessions revoked (v${nextVersion}).`,
        actor: 'Owner (Admin)',
        deviceLabel: 'Owner Studio • Security',
        severity: 'warning',
      });
      flash('ok', `Manager password updated & old sessions revoked (v${nextVersion}).`);
    } catch {
      flash('err', 'Failed to update Manager password.');
    } finally {
      setBusyKey(null);
    }
  };

  /**
   * Request Telegram-Only 2FA OTP for changing Owner Master Password.
   * Generates cryptographically secure 6-digit OTP strictly in memory.
   * Dispatches exclusively to Telegram Bot API.
   */
  const handleRequestTelegramOtp = async () => {
    if (requestingOtp) return;

    if (isLockoutActive) {
      flash('err', `Password rotation locked. Try again in ${formatMmSs(lockoutSecondsLeft)}.`);
      return;
    }

    if (isResendCoolingDown) {
      flash('err', `Please wait ${resendSecondsLeft}s before requesting a new OTP.`);
      return;
    }

    const cur = currentOwnerPass.trim();
    const p1 = newOwnerPass.trim();
    const p2 = confirmOwnerPass.trim();

    if (!cur) {
      flash('err', 'Enter your current Owner Master Password first.');
      return;
    }
    if (p1.length < 4) {
      flash('err', 'New Owner Master Password must be at least 4 characters.');
      return;
    }
    if (p1 !== p2) {
      flash('err', 'New Owner passwords do not match.');
      return;
    }

    // Verify current password first before sending OTP
    const curOk = await verifyPasswordAgainstHash(cur, settings.ownerPassHash);
    if (!curOk) {
      flash('err', 'Current Owner Master Password is incorrect.');
      return;
    }

    const effectiveToken =
      typeof props.telegramBotToken === 'string' && props.telegramBotToken.trim()
        ? props.telegramBotToken.trim()
        : getActiveTelegramConfig().botToken.trim();

    const effectiveChatId =
      typeof props.telegramChatId === 'string' && props.telegramChatId.trim()
        ? props.telegramChatId.trim()
        : getActiveTelegramConfig().chatId.trim();

    if (!effectiveToken || !effectiveChatId) {
      flash(
        'err',
        'Configure Telegram Bot Token & Chat ID in Integrations first to receive security OTPs.'
      );
      return;
    }

    setRequestingOtp(true);
    try {
      const otp = generateCryptographicOtp();
      activeOtpRef.current = otp;
      const expiresAt = Date.now() + OWNER_OTP_EXPIRY_MS;
      const resendAt = Date.now() + OWNER_OTP_RESEND_COOLDOWN_MS;
      setOtpExpiresAt(expiresAt);
      setResendCooldownUntil(resendAt);
      setNow(Date.now());

      const securityText = `🔐 Nix Network Security Alert: Your Owner Master Password change OTP is ${otp}. Valid for 3 minutes. Do not share this code with anyone.`;

      const response = await fetch(`https://api.telegram.org/bot${effectiveToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: effectiveChatId,
          text: securityText,
        }),
      });

      if (!response.ok) {
        throw new Error(`Telegram API responded with HTTP ${response.status}`);
      }

      flash('ok', '6-digit Telegram OTP dispatched! Valid for 3 minutes.');
    } catch {
      flash('err', 'Could not dispatch Telegram message. Check Bot Token & Chat ID in Integrations.');
    } finally {
      setRequestingOtp(false);
    }
  };

  /**
   * Verify Telegram OTP and rotate Owner Master Password.
   */
  const handleUpdateOwnerPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busyKey) return;

    if (isLockoutActive) {
      flash('err', `Password rotation locked. Try again in ${formatMmSs(lockoutSecondsLeft)}.`);
      return;
    }

    const cur = currentOwnerPass.trim();
    const p1 = newOwnerPass.trim();
    const p2 = confirmOwnerPass.trim();
    const enteredOtp = otpInput.trim();

    if (!cur) {
      flash('err', 'Enter your current Owner Master Password first.');
      return;
    }
    if (p1.length < 4) {
      flash('err', 'New Owner Master Password must be at least 4 characters.');
      return;
    }
    if (p1 !== p2) {
      flash('err', 'New Owner passwords do not match.');
      return;
    }

    if (!activeOtpRef.current || !otpExpiresAt || Date.now() > otpExpiresAt) {
      activeOtpRef.current = null;
      flash('err', 'Telegram OTP has expired. Please request a new OTP.');
      return;
    }

    if (enteredOtp.length !== 6 || !/^\d{6}$/.test(enteredOtp)) {
      flash('err', 'Please enter the exact 6-digit Telegram OTP.');
      return;
    }

    setBusyKey('owner_pass');
    try {
      // (a) Current Owner Password verified against stored SHA-256 hash
      const curOk = await verifyPasswordAgainstHash(cur, settings.ownerPassHash);
      if (!curOk) {
        flash('err', 'Current Owner Master Password is incorrect.');
        return;
      }

      // (b) Verify exact 6-digit Telegram OTP
      if (enteredOtp !== activeOtpRef.current) {
        const nextFailed = failedOtpAttempts + 1;
        if (nextFailed >= OWNER_OTP_MAX_ATTEMPTS) {
          activeOtpRef.current = null;
          setOtpExpiresAt(null);
          setResendCooldownUntil(null);
          setLockoutUntil(Date.now() + OWNER_OTP_LOCKOUT_MS);
          setFailedOtpAttempts(OWNER_OTP_MAX_ATTEMPTS);
          setOtpInput('');

          await pushSecurityAlertLog({
            type: 'OWNER_OTP_LOCKOUT',
            badgeLabel: '🚨 SECURITY LOCKOUT',
            headline: 'Owner Password Rotation Locked',
            subtitle: '3 consecutive failed Telegram 2FA OTP attempts. Locked for 10 minutes.',
            actor: 'System Security',
            deviceLabel: 'Owner Studio • Security',
            severity: 'danger',
          });
          flash('err', '3 failed OTP attempts. Password rotation locked for 10 minutes.');
          return;
        } else {
          setFailedOtpAttempts(nextFailed);
          flash(
            'err',
            `Invalid Telegram OTP. ${OWNER_OTP_MAX_ATTEMPTS - nextFailed} attempt(s) remaining.`
          );
          return;
        }
      }

      // (c) Hash with SHA-256 and update Firebase Realtime Database
      const nextHash = await sha256Hex(p1);
      const nowIso = new Date().toISOString();
      const updated = await patchSecuritySettingsInFirebase({
        ownerPassHash: nextHash,
        ownerPassUpdatedAt: nowIso,
        updatedBy: 'Owner (Admin • Telegram 2FA)',
      });
      setSettings(updated);

      // Invalidate and clear in-memory OTP immediately
      activeOtpRef.current = null;
      setOtpExpiresAt(null);
      setResendCooldownUntil(null);
      setFailedOtpAttempts(0);
      setOtpInput('');
      setCurrentOwnerPass('');
      setNewOwnerPass('');
      setConfirmOwnerPass('');

      await pushSecurityAlertLog({
        type: 'OWNER_PASSWORD_CHANGED',
        badgeLabel: '🔑 SECURITY UPDATED',
        headline: 'Owner Master Password updated via Telegram 2FA',
        subtitle: 'Verified 6-digit Telegram OTP • Master hash synced in Firebase settings/security.json.',
        actor: 'Owner (Admin)',
        deviceLabel: 'Owner Studio • Security',
        severity: 'warning',
      });
      flash('ok', 'Owner Master Password updated via Telegram 2FA & synced across devices.');
    } catch {
      flash('err', 'Failed to update Owner Master Password.');
    } finally {
      setBusyKey(null);
    }
  };

  const canSubmitOwnerPassword =
    !isLockoutActive &&
    busyKey !== 'owner_pass' &&
    currentOwnerPass.trim().length > 0 &&
    newOwnerPass.trim().length >= 4 &&
    newOwnerPass.trim() === confirmOwnerPass.trim() &&
    otpInput.trim().length === 6 &&
    /^\d{6}$/.test(otpInput.trim()) &&
    isOtpActive;

  return (
    <div className="space-y-4">
      {/* Live Kill-Switch & Manager Access Card */}
      <div className="rounded-2xl border border-[#00E676]/25 bg-black p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                settings.managerEnabled
                  ? 'border-[#00E676]/35 bg-[#00E676]/12 text-[#00E676]'
                  : 'border-red-500/40 bg-red-500/12 text-red-400'
              }`}
            >
              {settings.managerEnabled ? (
                <ShieldCheck className="h-4.5 w-4.5" />
              ) : (
                <ShieldAlert className="h-4.5 w-4.5" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white">
                Credential Governance &amp; Manager Access
              </h3>
              <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                Controls the isolated Manager Order Desk ({' '}
                <span className="font-mono text-[#d4d4d8]">?staff=desk</span> or 5 footer taps ).
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                <span
                  className={
                    syncStatus === 'live'
                      ? 'text-[#00E676]'
                      : syncStatus === 'offline'
                      ? 'text-red-400'
                      : 'text-amber-300'
                  }
                >
                  ● {syncStatus === 'live' ? 'Firebase Live' : syncStatus === 'offline' ? 'Offline' : 'Syncing'}
                </span>
                <span className="text-[#52525b]">•</span>
                <span className="text-[#a1a1aa]">
                  Session v{settings.managerSessionVersion}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busyKey === 'toggle'}
            onClick={() => void handleToggleManagerAccess()}
            className={`btn-tactile inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold disabled:opacity-50 ${
              settings.managerEnabled
                ? 'border-[#00E676]/50 bg-[#00E676]/15 text-[#00E676] hover:bg-[#00E676]/25'
                : 'border-red-500/50 bg-red-500/15 text-red-200 hover:bg-red-500/25'
            }`}
          >
            {busyKey === 'toggle' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Power className="h-3.5 w-3.5" />
            )}
            <span>
              Manager Desk Access: {settings.managerEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#18181b] bg-[#080B0A] p-3">
          <div className="text-[11px] text-[#a1a1aa]">
            Force-logout all currently signed-in Manager devices immediately without changing the password.
          </div>
          <button
            type="button"
            disabled={busyKey === 'revoke'}
            onClick={() => void handleRevokeSessions()}
            className="btn-tactile inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
          >
            {busyKey === 'revoke' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserX className="h-3.5 w-3.5" />
            )}
            <span>Revoke Active Manager Sessions</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-[#00E676]/40 bg-[#00E676]/12 text-[#00E676]'
                : 'border-red-500/40 bg-red-500/12 text-red-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <Check className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Rotate Manager Password */}
      <form
        onSubmit={(e) => void handleUpdateManagerPassword(e)}
        autoComplete="off"
        className="rounded-2xl border border-[#18181b] bg-black p-4 space-y-3"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#00E676]" />
          <h4 className="text-xs font-bold text-white">Update Manager Password</h4>
        </div>
        <p className="text-[11px] text-[#71717a]">
          Saves a SHA-256 hash to Firebase, invalidates the previous password, and kicks out active manager sessions. Direct owner action (no OTP required).
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            type="password"
            value={newMgrPass}
            onChange={(e) => setNewMgrPass(e.target.value)}
            placeholder="New Manager Password (min 4 chars)"
            className="h-9 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
          />
          <input
            type="password"
            value={confirmMgrPass}
            onChange={(e) => setConfirmMgrPass(e.target.value)}
            placeholder="Confirm Manager Password"
            className="h-9 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busyKey === 'mgr_pass'}
          className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00E676] px-4 text-xs font-bold text-black hover:bg-[#19ff96] disabled:opacity-50"
        >
          {busyKey === 'mgr_pass' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>Update Manager Password</span>
        </button>
      </form>

      {/* Change Owner Master Password (Telegram-Only 2FA Protected) */}
      <form
        onSubmit={(e) => void handleUpdateOwnerPassword(e)}
        autoComplete="off"
        className="rounded-2xl border border-[#00E676]/30 bg-black p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#00E676]" />
            <h4 className="text-xs font-bold text-white">
              Change Owner Master Password <span className="text-[#00E676]">• Telegram 2FA Protected</span>
            </h4>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#00E676]">
            <Lock className="h-3 w-3" />
            Zero-Leakage 2FA
          </span>
        </div>

        <p className="text-[11px] leading-relaxed text-[#71717a]">
          Updating the master password requires current password verification, matching new credentials, and an exclusive 6-digit OTP sent to your private Telegram Bot.
        </p>

        {/* Lockout Warning Banner */}
        {isLockoutActive && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/50 bg-red-500/15 p-3 text-xs text-red-200">
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
            <div className="min-w-0">
              <p className="font-bold">Password Rotation Temporarily Locked</p>
              <p className="text-[11px] text-red-300">
                3 failed OTP attempts recorded. Locked for security. Try again in{' '}
                <span className="font-mono font-bold text-white">
                  {formatMmSs(lockoutSecondsLeft)}
                </span>
                .
              </p>
            </div>
          </div>
        )}

        {/* Current & New Password Inputs */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold text-[#a1a1aa]">
              Current Master Password *
            </label>
            <input
              type="password"
              value={currentOwnerPass}
              onChange={(e) => setCurrentOwnerPass(e.target.value)}
              placeholder="Current Master Password"
              disabled={isLockoutActive || busyKey === 'owner_pass'}
              className="h-9 w-full rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none disabled:opacity-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold text-[#a1a1aa]">
              New Master Password (4+ chars) *
            </label>
            <input
              type="password"
              value={newOwnerPass}
              onChange={(e) => setNewOwnerPass(e.target.value)}
              placeholder="New Master Password"
              disabled={isLockoutActive || busyKey === 'owner_pass'}
              className="h-9 w-full rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none disabled:opacity-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold text-[#a1a1aa]">
              Confirm New Password *
            </label>
            <input
              type="password"
              value={confirmOwnerPass}
              onChange={(e) => setConfirmOwnerPass(e.target.value)}
              placeholder="Confirm New Password"
              disabled={isLockoutActive || busyKey === 'owner_pass'}
              className="h-9 w-full rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none disabled:opacity-50"
            />
          </div>
        </div>

        {/* Telegram OTP Request & Entry Section */}
        <div className="rounded-xl border border-[#18181b] bg-[#080B0A] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-xs font-bold text-white">Telegram 2FA Verification</span>
              <p className="text-[10.5px] text-[#71717a]">
                OTP is dispatched exclusively via Telegram Bot API. Never sent to Discord or email.
              </p>
            </div>

            <button
              type="button"
              disabled={
                requestingOtp ||
                isLockoutActive ||
                isResendCoolingDown ||
                !currentOwnerPass.trim() ||
                newOwnerPass.trim().length < 4 ||
                newOwnerPass.trim() !== confirmOwnerPass.trim()
              }
              onClick={() => void handleRequestTelegramOtp()}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#00E676]/50 bg-[#00E676]/15 px-3 text-xs font-bold text-[#00E676] hover:bg-[#00E676]/25 disabled:opacity-40 shrink-0"
            >
              {requestingOtp ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>
                {isResendCoolingDown
                  ? `Resend in ${resendSecondsLeft}s`
                  : isOtpActive
                  ? 'Resend Telegram OTP'
                  : 'Request Telegram OTP'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full sm:w-56">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-Digit OTP"
                disabled={!isOtpActive || isLockoutActive || busyKey === 'owner_pass'}
                className="h-10 w-full rounded-lg border border-[#27272a] bg-black px-3 text-center font-mono text-sm tracking-widest text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none disabled:opacity-40"
              />
            </div>

            {isOtpActive ? (
              <div className="flex items-center gap-2 font-mono text-xs text-amber-300">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  Valid for {formatMmSs(otpSecondsLeft)} • {3 - failedOtpAttempts} attempt(s) left
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-[#71717a]">
                Fill password fields above and tap &ldquo;Request Telegram OTP&rdquo; to receive your verification code.
              </p>
            )}
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[10.5px] text-[#71717a]">
            Updates SHA-256 hash in Firebase RTDB &amp; clears in-memory OTP immediately upon verification.
          </p>

          <button
            type="submit"
            disabled={!canSubmitOwnerPassword}
            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#00E676] bg-[#00E676] px-4 text-xs font-bold text-black hover:bg-[#19ff96] disabled:opacity-35"
          >
            {busyKey === 'owner_pass' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <KeyRound className="h-3.5 w-3.5" />
            )}
            <span>Verify &amp; Update Owner Password</span>
          </button>
        </div>
      </form>
    </div>
  );
}

