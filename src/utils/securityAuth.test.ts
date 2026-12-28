import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKOUT_COOLDOWN_MS,
  DEFAULT_MANAGER_PASS_HASH,
  DEFAULT_OWNER_PASS_HASH,
  IDLE_AUTO_LOCK_MS,
  LOCKOUT_DURATION_MS,
  applyFailedAttempt,
  coerceSecuritySettings,
  computeCooldownRemainingMs,
  createDefaultSecuritySettings,
  evaluateManagerSessionValidity,
  formatMmSs,
  generateCryptographicOtp,
  getLockoutRemainingMsFromState,
  isManagerActionAllowed,
  isSessionIdleExpired,
  sanitizeContactInput,
  sanitizeDiscordHandle,
  sanitizeTextInput,
  sha256Hex,
  verifyPasswordAgainstHash,
} from './securityAuth';

test('sha256Hex matches default owner and manager credential hashes', async () => {
  const ownerCandidate = await sha256Hex('0808');
  const managerCandidate = await sha256Hex('1234');
  assert.equal(ownerCandidate, DEFAULT_OWNER_PASS_HASH);
  assert.equal(managerCandidate, DEFAULT_MANAGER_PASS_HASH);
  assert.equal(await verifyPasswordAgainstHash('0808', DEFAULT_OWNER_PASS_HASH), true);
  assert.equal(await verifyPasswordAgainstHash('1234', DEFAULT_OWNER_PASS_HASH), false);
  assert.equal(await verifyPasswordAgainstHash('1234', DEFAULT_MANAGER_PASS_HASH), true);
  assert.equal(await verifyPasswordAgainstHash('0808', DEFAULT_MANAGER_PASS_HASH), false);
});

test('coerceSecuritySettings enforces safe fallbacks for malformed RTDB payloads', () => {
  const defaults = createDefaultSecuritySettings();
  const coerced = coerceSecuritySettings(
    {
      ownerPassHash: 'not-a-hash',
      managerPassHash: DEFAULT_MANAGER_PASS_HASH.toUpperCase(),
      managerEnabled: false,
      managerSessionVersion: 0,
    },
    defaults
  );
  assert.equal(coerced.ownerPassHash, defaults.ownerPassHash);
  assert.equal(coerced.managerPassHash, DEFAULT_MANAGER_PASS_HASH);
  assert.equal(coerced.managerEnabled, false);
  assert.equal(coerced.managerSessionVersion, 1);
});

test('isManagerActionAllowed strictly permits only the 4 approved triage actions', () => {
  assert.equal(isManagerActionAllowed('mark_seen'), true);
  assert.equal(isManagerActionAllowed('claim'), true);
  assert.equal(isManagerActionAllowed('approve_start'), true);
  assert.equal(isManagerActionAllowed('reject'), true);

  assert.equal(isManagerActionAllowed('deliver'), false);
  assert.equal(isManagerActionAllowed('reset_review'), false);
  assert.equal(isManagerActionAllowed('delete'), false);
  assert.equal(isManagerActionAllowed('edit'), false);
  assert.equal(isManagerActionAllowed('block_user'), false);
});

test('evaluateManagerSessionValidity handles kill-switch and session version revocation', () => {
  assert.deepEqual(
    evaluateManagerSessionValidity(
      { managerEnabled: true, managerSessionVersion: 2 },
      2
    ),
    { valid: true }
  );

  const disabled = evaluateManagerSessionValidity(
    { managerEnabled: false, managerSessionVersion: 2 },
    2
  );
  assert.equal(disabled.valid, false);
  assert.equal(disabled.reason, 'Manager access has been disabled by the Owner.');

  const revoked = evaluateManagerSessionValidity(
    { managerEnabled: true, managerSessionVersion: 3 },
    2
  );
  assert.equal(revoked.valid, false);
  assert.match(revoked.reason ?? '', /revoked/i);
});

test('applyFailedAttempt locks login for 60 seconds after 5 failed attempts', () => {
  const start = 1_000_000;
  let state = { failedAttempts: 0, lockedUntil: 0 };
  for (let i = 1; i <= 4; i += 1) {
    const res = applyFailedAttempt(state, start);
    assert.equal(res.triggeredLockout, false);
    assert.equal(res.next.failedAttempts, i);
    assert.equal(getLockoutRemainingMsFromState(res.next, start), 0);
    state = res.next;
  }

  const fifth = applyFailedAttempt(state, start);
  assert.equal(fifth.triggeredLockout, true);
  assert.equal(getLockoutRemainingMsFromState(fifth.next, start), LOCKOUT_DURATION_MS);
  assert.equal(getLockoutRemainingMsFromState(fifth.next, start + 61_000), 0);

  // After lockout expires, counter resets cleanly
  const afterExpiry = applyFailedAttempt(fifth.next, start + 61_000);
  assert.equal(afterExpiry.triggeredLockout, false);
  assert.equal(afterExpiry.next.failedAttempts, 1);
});

test('isSessionIdleExpired enforces 30-minute inactivity lock', () => {
  const now = 10_000_000;
  assert.equal(isSessionIdleExpired(now - IDLE_AUTO_LOCK_MS + 1000, now), false);
  assert.equal(isSessionIdleExpired(now - IDLE_AUTO_LOCK_MS, now), true);
  assert.equal(isSessionIdleExpired(0, now), true);
});

test('computeCooldownRemainingMs enforces 45-second checkout cooldown', () => {
  const now = 5_000_000;
  assert.equal(computeCooldownRemainingMs(now - 10_000, now), CHECKOUT_COOLDOWN_MS - 10_000);
  assert.equal(computeCooldownRemainingMs(now - CHECKOUT_COOLDOWN_MS, now), 0);
  assert.equal(computeCooldownRemainingMs(now + 1000, now), 0);
});

test('sanitizeTextInput strips HTML, scripts, event handlers, and dangerous URIs', () => {
  assert.equal(
    sanitizeTextInput('<script>alert("xss")</script>Alex <b>Pro</b>'),
    'Alex Pro'
  );
  assert.equal(
    sanitizeTextInput('<img src=x onerror=alert(1)>javascript:alert(1) Hello'),
    'alert(1) Hello'
  );
  assert.equal(
    sanitizeDiscordHandle('  @nix<script>bad</script> user`  '),
    '@nixuser'
  );
  assert.equal(
    sanitizeContactInput('Email: user@example.com<svg onload=x>'),
    'Email: user@example.com'
  );
});

test('generateCryptographicOtp generates 6-digit numeric codes and formatMmSs formats properly', () => {
  for (let i = 0; i < 20; i++) {
    const code = generateCryptographicOtp();
    assert.equal(code.length, 6);
    assert.match(code, /^\d{6}$/);
  }

  assert.equal(formatMmSs(180), '3:00');
  assert.equal(formatMmSs(179), '2:59');
  assert.equal(formatMmSs(65), '1:05');
  assert.equal(formatMmSs(9), '0:09');
  assert.equal(formatMmSs(0), '0:00');
  assert.equal(formatMmSs(-5), '0:00');
});

test('coerceSecuritySettings preserves ownerPassUpdatedAt when present', () => {
  const ts = '2026-12-28T16:00:00.000Z';
  const coerced = coerceSecuritySettings({
    ownerPassHash: DEFAULT_OWNER_PASS_HASH,
    ownerPassUpdatedAt: ts,
  });
  assert.equal(coerced.ownerPassUpdatedAt, ts);
});
