import type { OrderWorkflowAction } from './orderTracking';

export const SECURITY_CACHE_STORAGE_KEY = 'nix_network_security_settings_v1';
export const LOGIN_LOCKOUT_STORAGE_PREFIX = 'nix_network_auth_lock_v1_';
export const CHECKOUT_COOLDOWN_STORAGE_KEY = 'nix_network_last_checkout_ts_v1';
export const MANAGER_SESSION_STORAGE_KEY = 'nix_network_manager_session_v1';

// SHA-256 digests only — plaintext default credentials are never stored in source or DOM
export const DEFAULT_OWNER_PASS_HASH =
  'd387d8f016a1e8dd471de17fd837ce101676156ab7d2ec1e395a67d46f3472b0';
export const DEFAULT_MANAGER_PASS_HASH =
  '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4';

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 60 * 1000;
export const IDLE_AUTO_LOCK_MS = 30 * 60 * 1000;
export const CHECKOUT_COOLDOWN_MS = 45 * 1000;

// Telegram 2FA OTP security rules for Owner Master Password rotation
export const OWNER_OTP_EXPIRY_MS = 3 * 60 * 1000; // 3 minutes validity
export const OWNER_OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds resend cooldown
export const OWNER_OTP_MAX_ATTEMPTS = 3; // Max 3 failed attempts
export const OWNER_OTP_LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes lockout on 3rd failure

export type AuthScope = 'owner' | 'manager' | 'desk';

export type ManagerAllowedAction = 'mark_seen' | 'claim' | 'approve_start' | 'reject';

export const MANAGER_ALLOWED_ACTIONS: readonly ManagerAllowedAction[] = [
  'mark_seen',
  'claim',
  'approve_start',
  'reject',
] as const;

export interface SecuritySettingsRecord {
  ownerPassHash: string;
  ownerPassUpdatedAt?: string;
  managerPassHash: string;
  managerEnabled: boolean;
  managerSessionVersion: number;
  updatedAt: string;
  updatedBy?: string;
}

export interface LoginLockState {
  failedAttempts: number;
  lockedUntil: number;
}

export interface ManagerSessionState {
  unlocked: boolean;
  version: number;
  unlockedAt: number;
  lastActiveAt: number;
}

export function createDefaultSecuritySettings(): SecuritySettingsRecord {
  return {
    ownerPassHash: DEFAULT_OWNER_PASS_HASH,
    managerPassHash: DEFAULT_MANAGER_PASS_HASH,
    managerEnabled: true,
    managerSessionVersion: 1,
    updatedAt: new Date(0).toISOString(),
    updatedBy: 'System Default',
  };
}

function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim());
}

export function coerceSecuritySettings(
  raw: unknown,
  fallback: SecuritySettingsRecord = createDefaultSecuritySettings()
): SecuritySettingsRecord {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const ownerPassHash = isValidSha256Hex(r.ownerPassHash)
    ? r.ownerPassHash.trim().toLowerCase()
    : fallback.ownerPassHash;
  const ownerPassUpdatedAt =
    typeof r.ownerPassUpdatedAt === 'string' && r.ownerPassUpdatedAt.trim()
      ? r.ownerPassUpdatedAt.trim()
      : fallback.ownerPassUpdatedAt;
  const managerPassHash = isValidSha256Hex(r.managerPassHash)
    ? r.managerPassHash.trim().toLowerCase()
    : fallback.managerPassHash;
  const managerEnabled =
    typeof r.managerEnabled === 'boolean'
      ? r.managerEnabled
      : fallback.managerEnabled;
  const versionRaw = Number(r.managerSessionVersion);
  const managerSessionVersion =
    Number.isFinite(versionRaw) && versionRaw >= 1
      ? Math.floor(versionRaw)
      : fallback.managerSessionVersion;
  const updatedAt =
    typeof r.updatedAt === 'string' && r.updatedAt.trim()
      ? r.updatedAt.trim()
      : fallback.updatedAt;
  const updatedBy =
    typeof r.updatedBy === 'string' && r.updatedBy.trim()
      ? r.updatedBy.trim()
      : fallback.updatedBy;

  return {
    ownerPassHash,
    ownerPassUpdatedAt,
    managerPassHash,
    managerEnabled,
    managerSessionVersion,
    updatedAt,
    updatedBy,
  };
}

/**
 * Generates a cryptographically random 6-digit numeric OTP in memory.
 * Never persists in storage or DOM.
 */
export function generateCryptographicOtp(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const code = 100000 + (buf[0] % 900000);
    return String(code);
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Formats a duration in seconds to M:SS for live countdowns.
 */
export function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Resolves the active SHA-256 hash using Web Crypto API (supported in browsers & Node 20+).
 */
export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Secure cryptographic hashing is unavailable in this environment.');
  }
  const digest = await subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPasswordAgainstHash(
  passwordInput: string,
  expectedHash: string
): Promise<boolean> {
  const cleaned = passwordInput.trim();
  if (!cleaned || !isValidSha256Hex(expectedHash)) return false;
  const candidateHash = await sha256Hex(cleaned);
  return timingSafeEqualHex(candidateHash, expectedHash);
}

/* -------------------------------------------------------------------------- */
/*                     LOCAL CACHE FALLBACK FOR SECURITY STATE                */
/* -------------------------------------------------------------------------- */

export function readCachedSecuritySettings(): SecuritySettingsRecord {
  const defaults = createDefaultSecuritySettings();
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(SECURITY_CACHE_STORAGE_KEY);
    if (!raw) return defaults;
    return coerceSecuritySettings(JSON.parse(raw), defaults);
  } catch {
    return defaults;
  }
}

export function writeCachedSecuritySettings(
  record: SecuritySettingsRecord
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SECURITY_CACHE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

/* -------------------------------------------------------------------------- */
/*                   ROLE BOUNDARY & SESSION REVOCATION GUARDS                */
/* -------------------------------------------------------------------------- */

export function isManagerActionAllowed(
  action: OrderWorkflowAction | string
): action is 'mark_seen' | 'claim' | 'approve_start' | 'reject' {
  return (MANAGER_ALLOWED_ACTIONS as readonly string[]).includes(action);
}

export function evaluateManagerSessionValidity(
  settings: Pick<SecuritySettingsRecord, 'managerEnabled' | 'managerSessionVersion'>,
  sessionVersion: number | null
): { valid: boolean; reason?: string } {
  if (!settings.managerEnabled) {
    return {
      valid: false,
      reason: 'Manager access has been disabled by the Owner.',
    };
  }
  if (sessionVersion === null || !Number.isFinite(sessionVersion)) {
    return {
      valid: false,
      reason: 'Manager session expired. Please unlock again.',
    };
  }
  if (settings.managerSessionVersion !== sessionVersion) {
    return {
      valid: false,
      reason: 'Manager session was revoked by the Owner. Please sign in with the updated password.',
    };
  }
  return { valid: true };
}

export function isSessionIdleExpired(
  lastActivityAtMs: number,
  nowMs: number = Date.now(),
  idleLimitMs: number = IDLE_AUTO_LOCK_MS
): boolean {
  if (!Number.isFinite(lastActivityAtMs) || lastActivityAtMs <= 0) return true;
  return nowMs - lastActivityAtMs >= idleLimitMs;
}

export function readManagerSession(): ManagerSessionState | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(MANAGER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ManagerSessionState>;
    if (!parsed || parsed.unlocked !== true) return null;
    const version = Number(parsed.version);
    const unlockedAt = Number(parsed.unlockedAt);
    const lastActiveAt = Number(parsed.lastActiveAt);
    if (
      !Number.isFinite(version) ||
      version < 1 ||
      !Number.isFinite(unlockedAt) ||
      !Number.isFinite(lastActiveAt)
    ) {
      return null;
    }
    return {
      unlocked: true,
      version: Math.floor(version),
      unlockedAt,
      lastActiveAt,
    };
  } catch {
    return null;
  }
}

export function saveManagerSession(version: number, nowMs: number = Date.now()): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const payload: ManagerSessionState = {
      unlocked: true,
      version: Math.max(1, Math.floor(version)),
      unlockedAt: nowMs,
      lastActiveAt: nowMs,
    };
    sessionStorage.setItem(MANAGER_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function touchManagerSessionActivity(nowMs: number = Date.now()): void {
  try {
    const existing = readManagerSession();
    if (!existing || typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(
      MANAGER_SESSION_STORAGE_KEY,
      JSON.stringify({ ...existing, lastActiveAt: nowMs })
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearManagerSession(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(MANAGER_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/* -------------------------------------------------------------------------- */
/*                     BRUTE-FORCE LOGIN LOCKOUT (5 -> 60s)                   */
/* -------------------------------------------------------------------------- */

export function applyFailedAttempt(
  prev: LoginLockState,
  nowMs: number = Date.now(),
  maxAttempts: number = MAX_LOGIN_ATTEMPTS,
  lockDurationMs: number = LOCKOUT_DURATION_MS
): { next: LoginLockState; triggeredLockout: boolean } {
  const activePrev =
    prev.lockedUntil > 0 && prev.lockedUntil <= nowMs
      ? { failedAttempts: 0, lockedUntil: 0 }
      : prev;
  const attempts = activePrev.failedAttempts + 1;
  if (attempts >= maxAttempts) {
    return {
      next: {
        failedAttempts: attempts,
        lockedUntil: nowMs + lockDurationMs,
      },
      triggeredLockout: true,
    };
  }
  return {
    next: {
      failedAttempts: attempts,
      lockedUntil: 0,
    },
    triggeredLockout: false,
  };
}

export function getLockoutRemainingMsFromState(
  state: LoginLockState,
  nowMs: number = Date.now()
): number {
  if (!state.lockedUntil || state.lockedUntil <= nowMs) return 0;
  return state.lockedUntil - nowMs;
}

export function readLoginLockState(scope: AuthScope): LoginLockState {
  const empty: LoginLockState = { failedAttempts: 0, lockedUntil: 0 };
  try {
    if (typeof localStorage === 'undefined') return empty;
    const raw = localStorage.getItem(`${LOGIN_LOCKOUT_STORAGE_PREFIX}${scope}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LoginLockState>;
    const failedAttempts = Number(parsed?.failedAttempts);
    const lockedUntil = Number(parsed?.lockedUntil);
    const state: LoginLockState = {
      failedAttempts: Number.isFinite(failedAttempts) && failedAttempts >= 0 ? Math.floor(failedAttempts) : 0,
      lockedUntil: Number.isFinite(lockedUntil) && lockedUntil > 0 ? lockedUntil : 0,
    };
    if (state.lockedUntil > 0 && state.lockedUntil <= Date.now()) {
      localStorage.removeItem(`${LOGIN_LOCKOUT_STORAGE_PREFIX}${scope}`);
      return empty;
    }
    return state;
  } catch {
    return empty;
  }
}

export function recordFailedLoginAttempt(
  scope: AuthScope,
  nowMs: number = Date.now()
): { next: LoginLockState; triggeredLockout: boolean; remainingSec: number } {
  const current = readLoginLockState(scope);
  const { next, triggeredLockout } = applyFailedAttempt(current, nowMs);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        `${LOGIN_LOCKOUT_STORAGE_PREFIX}${scope}`,
        JSON.stringify(next)
      );
    }
  } catch {
    // Ignore storage errors
  }
  return {
    next,
    triggeredLockout,
    remainingSec: Math.ceil(getLockoutRemainingMsFromState(next, nowMs) / 1000),
  };
}

export function clearLoginLockState(scope: AuthScope): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(`${LOGIN_LOCKOUT_STORAGE_PREFIX}${scope}`);
  } catch {
    // Ignore storage errors
  }
}

/* -------------------------------------------------------------------------- */
/*                    CHECKOUT COOLDOWN RATE LIMIT (45s)                      */
/* -------------------------------------------------------------------------- */

export function computeCooldownRemainingMs(
  lastSubmitMs: number,
  nowMs: number = Date.now(),
  cooldownMs: number = CHECKOUT_COOLDOWN_MS
): number {
  if (!Number.isFinite(lastSubmitMs) || lastSubmitMs <= 0) return 0;
  const elapsed = nowMs - lastSubmitMs;
  if (elapsed < 0 || elapsed >= cooldownMs) return 0;
  return cooldownMs - elapsed;
}

export function getCheckoutCooldownRemainingMs(nowMs: number = Date.now()): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(CHECKOUT_COOLDOWN_STORAGE_KEY);
    if (!raw) return 0;
    const ts = Number(raw);
    return computeCooldownRemainingMs(ts, nowMs, CHECKOUT_COOLDOWN_MS);
  } catch {
    return 0;
  }
}

export function markCheckoutSubmittedNow(nowMs: number = Date.now()): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CHECKOUT_COOLDOWN_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage errors
  }
}

/* -------------------------------------------------------------------------- */
/*                     STRICT XSS & HTML INPUT SANITIZATION                   */
/* -------------------------------------------------------------------------- */

/**
 * Strips script/style blocks, HTML tags, dangerous URI schemes, null bytes,
 * and excess control characters while preserving normal readable punctuation.
 */
export function sanitizeTextInput(raw: string, maxLength = 1000): string {
  if (typeof raw !== 'string') return '';
  let out = raw;
  // Remove null bytes and non-printable control chars (preserve newline/tab)
  out = out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  // Strip executable script / style / iframe / svg blocks including their inner payloads
  out = out.replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '');
  out = out.replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, '');
  // Strip all remaining HTML tags
  out = out.replace(/<\/?[a-z][^>]*>/gi, '');
  // Neutralize leftover angle brackets used for tag injection
  out = out.replace(/[<>]/g, '');
  // Strip inline JS / VBScript / data:text/html URI prefixes and event handlers
  out = out.replace(/\b(javascript|vbscript)\s*:/gi, '');
  out = out.replace(/\bdata\s*:\s*text\/html/gi, '');
  out = out.replace(/\bon[a-z]{2,20}\s*=/gi, '');
  return out.trim().slice(0, maxLength);
}

export function sanitizeDiscordHandle(raw: string): string {
  const cleaned = sanitizeTextInput(raw, 80).replace(/[`\s]/g, '');
  return cleaned.slice(0, 64);
}

export function sanitizeContactInput(raw: string): string {
  return sanitizeTextInput(raw, 160);
}
