export const OWNER_PIN_STORAGE_KEY = 'nix_network_owner_pin';
export const OTP_TTL_MS = 5 * 60 * 1000;

// Private 2FA OTP channels ONLY (strictly isolated — zero Discord webhook usage)
const TELEGRAM_BOT_TOKEN = '9019188976:AAHOKvluthDsHOdqV_vRz7qBDWijEnMe7VY';
const TELEGRAM_CHAT_ID = '9059839295';
const GMAIL_OTP_ENDPOINT = 'https://formsubmit.co/ajax/nikxnetwork@gmail.com';

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function generateNumericOtp(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const code = 100000 + (buf[0] % 900000);
    return String(code);
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function loadOwnerPin(fallback = '1215'): string {
  try {
    const stored = localStorage.getItem(OWNER_PIN_STORAGE_KEY);
    if (stored && stored.trim().length >= 4) {
      return stored.trim();
    }
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export function saveOwnerPin(nextPin: string): void {
  try {
    localStorage.setItem(OWNER_PIN_STORAGE_KEY, nextPin.trim());
  } catch {
    // Ignore storage errors
  }
}

/**
 * Dispatches the 6-digit admin security OTP strictly to Telegram Bot & Gmail.
 * NEVER sends OTP or PIN reset events to any Discord Webhook.
 */
export async function sendOwnerSecurityOtp(
  otp: string
): Promise<{ telegramSent: boolean; emailSent: boolean }> {
  const telegramText =
    `🔐 <b>NIX NETWORK • ADMIN SECURITY OTP</b>\n` +
    `━━━━━━━━━━━━━━━━━━\n` +
    `Your PIN change verification code is: <code>${otp}</code>\n` +
    `⏳ Valid for 5 minutes. Do not share this code.`;

  const results = await Promise.allSettled([
    fetchWithTimeout(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          parse_mode: 'HTML',
          text: telegramText,
        }),
      },
      5000
    ).then((res) => res.ok),
    fetchWithTimeout(
      GMAIL_OTP_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          _subject: 'Nix Network Admin Security OTP',
          OTP_Code: otp,
          Message: 'Your Nix Network Owner Studio verification OTP (valid 5 mins).',
        }),
      },
      5000
    ).then((res) => res.ok),
  ]);

  return {
    telegramSent: results[0].status === 'fulfilled' && results[0].value === true,
    emailSent: results[1].status === 'fulfilled' && results[1].value === true,
  };
}
