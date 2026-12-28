import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  ArrowRight,
  Ban,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileText,
  IndianRupee,
  Loader2,
  Mail,
  Minus,
  Plus,
  ShoppingCart,
  Square,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  CONTACT_EMAIL,
  DISCORD_RECEIPTS_WEBHOOK_URL,
  DISCORD_WEBHOOK_URL,
  FORMSUBMIT_EMAIL_ENDPOINT,
  OFFICIAL_DISCORD_INVITE,
  YOUTUBE_CHANNEL_URL,
  type CatalogItem,
  formatInr,
} from '../data/catalog';
import { DiscordIcon, WhatsAppIcon, YouTubeIcon } from './SocialIcons';
import {
  CHECKOUT_COOLDOWN_MS,
  getCheckoutCooldownRemainingMs,
  markCheckoutSubmittedNow,
  sanitizeContactInput,
  sanitizeDiscordHandle,
  sanitizeTextInput,
} from '../utils/securityAuth';
import {
  downloadReceiptPng,
  generateReceiptPngBlob,
  type ReceiptLineItem,
} from '../utils/receiptGenerator';
import { getPastOrderKey, OrderReceiptIcon } from './PastOrdersDrawer';
import { OrderReviewTimerCard } from './OrderReviewTimerCard';
import { CourierOrderTracker } from './CourierOrderTracker';
import {
  createInitialTrackingMeta,
  formatTrackerTimestamp,
  getLifecycleDisplayMeta,
  normalizeOrderLifecycle,
  updateOrderChannelDispatches,
  type PastOrder,
} from '../utils/orderTracking';
import {
  checkBlockedUserForCheckout,
  getOrCreateClientUid,
  patchOrderInFirebase,
  pushOrderToFirebase,
} from '../utils/firebaseSync';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';
import { playOrderSuccessSFX, unlockOrderSuccessAudio } from '../utils/orderSuccessSfx';

export interface CartEntry {
  item: CatalogItem;
  quantity: number;
}

export interface CartCopyOverrides {
  cartTitle?: string;
  checkoutButtonLabel?: string;
  deliveryInstructions?: string;
  directDiscordUrl?: string;
  discordInviteUrl?: string;
  youtubeUrl?: string;
  emailAddress?: string;
  orderConfirmedTitle?: string;
  orderConfirmedMessage?: string;
  orderReviewTitle?: string;
  orderReviewSubtitle?: string;
  orderTimerHours?: number;
  orderTimerMode?: 'countdown' | 'elapsed';
}

interface CartDrawerProps {
  open: boolean;
  entries: CartEntry[];
  orders?: PastOrder[];
  initialTab?: 'cart' | 'orders';
  copyOverrides?: CartCopyOverrides;
  onClose: () => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onRemove: (itemId: string) => void;
  onClearCart: () => void;
  onOrderSubmitted?: (order: PastOrder) => void;
  onDeleteOrder?: (orderKey: string) => void;
  onDeleteSelectedOrders?: (orderKeys: string[]) => void;
  onClearOrders?: () => void;
}

interface ConfirmationState {
  orderRef: string;
  orderId: string;
  clientName: string;
  discordTag: string;
  contact: string;
  totalLabel: string;
  budgetLabel: string;
  items: ReceiptLineItem[];
  itemCount: number;
  notes: string;
  timestampIso: string;
  receiptPreviewUrl: string | null;
  receiptBlob: Blob | null;
}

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

const BUDGET_PRESETS = [
  'Match Estimate',
  '₹500 – ₹1,000',
  '₹1,000 – ₹3,000',
  '₹3,000 – ₹5,000',
  '₹5,000+',
] as const;

const CELEBRATION_SPARKLES: { sx: string; sy: string; delay: string; color: string; size: string }[] = [
  { sx: '-64px', sy: '-54px', delay: '140ms', color: '#00E676', size: 'h-2 w-2' },
  { sx: '68px', sy: '-50px', delay: '170ms', color: '#FFFFFF', size: 'h-1.5 w-1.5' },
  { sx: '-82px', sy: '8px', delay: '200ms', color: '#FFFFFF', size: 'h-1.5 w-1.5' },
  { sx: '84px', sy: '10px', delay: '150ms', color: '#00E676', size: 'h-2 w-2' },
  { sx: '-56px', sy: '66px', delay: '210ms', color: '#00E676', size: 'h-1.5 w-1.5' },
  { sx: '58px', sy: '64px', delay: '185ms', color: '#FFFFFF', size: 'h-2 w-2' },
  { sx: '0px', sy: '-84px', delay: '155ms', color: '#00E676', size: 'h-1.5 w-1.5' },
  { sx: '0px', sy: '86px', delay: '220ms', color: '#00E676', size: 'h-1.5 w-1.5' },
];

interface CountryCodeOption {
  iso: string;
  flag: string;
  dial: string;
  name: string;
  minDigits: number;
  maxDigits: number;
  placeholder: string;
}

const COUNTRY_CODES: CountryCodeOption[] = [
  { iso: 'IN', flag: '🇮🇳', dial: '+91', name: 'India', minDigits: 10, maxDigits: 10, placeholder: '9876543210' },
  { iso: 'PK', flag: '🇵🇰', dial: '+92', name: 'Pakistan', minDigits: 10, maxDigits: 10, placeholder: '3001234567' },
  { iso: 'US', flag: '🇺🇸', dial: '+1', name: 'United States', minDigits: 10, maxDigits: 10, placeholder: '2025550147' },
  { iso: 'GB', flag: '🇬🇧', dial: '+44', name: 'United Kingdom', minDigits: 10, maxDigits: 10, placeholder: '7911123456' },
  { iso: 'AE', flag: '🇦🇪', dial: '+971', name: 'UAE', minDigits: 9, maxDigits: 9, placeholder: '501234567' },
  { iso: 'SA', flag: '🇸🇦', dial: '+966', name: 'Saudi Arabia', minDigits: 9, maxDigits: 9, placeholder: '501234567' },
  { iso: 'BD', flag: '🇧🇩', dial: '+880', name: 'Bangladesh', minDigits: 10, maxDigits: 10, placeholder: '1712345678' },
  { iso: 'NP', flag: '🇳🇵', dial: '+977', name: 'Nepal', minDigits: 10, maxDigits: 10, placeholder: '9812345678' },
  { iso: 'CA', flag: '🇨🇦', dial: '+1', name: 'Canada', minDigits: 10, maxDigits: 10, placeholder: '4165550147' },
  { iso: 'AU', flag: '🇦🇺', dial: '+61', name: 'Australia', minDigits: 9, maxDigits: 9, placeholder: '412345678' },
  { iso: 'DE', flag: '🇩🇪', dial: '+49', name: 'Germany', minDigits: 10, maxDigits: 11, placeholder: '15123456789' },
  { iso: 'FR', flag: '🇫🇷', dial: '+33', name: 'France', minDigits: 9, maxDigits: 9, placeholder: '612345678' },
  { iso: 'SG', flag: '🇸🇬', dial: '+65', name: 'Singapore', minDigits: 8, maxDigits: 8, placeholder: '81234567' },
  { iso: 'JP', flag: '🇯🇵', dial: '+81', name: 'Japan', minDigits: 10, maxDigits: 10, placeholder: '9012345678' },
  { iso: 'BR', flag: '🇧🇷', dial: '+55', name: 'Brazil', minDigits: 11, maxDigits: 11, placeholder: '11987654321' },
  { iso: 'LK', flag: '🇱🇰', dial: '+94', name: 'Sri Lanka', minDigits: 9, maxDigits: 9, placeholder: '712345678' },
  { iso: 'MY', flag: '🇲🇾', dial: '+60', name: 'Malaysia', minDigits: 9, maxDigits: 10, placeholder: '123456789' },
  { iso: 'ID', flag: '🇮🇩', dial: '+62', name: 'Indonesia', minDigits: 9, maxDigits: 12, placeholder: '81234567890' },
  { iso: 'PH', flag: '🇵🇭', dial: '+63', name: 'Philippines', minDigits: 10, maxDigits: 10, placeholder: '9171234567' },
  { iso: 'TH', flag: '🇹🇭', dial: '+66', name: 'Thailand', minDigits: 9, maxDigits: 9, placeholder: '812345678' },
  { iso: 'VN', flag: '🇻🇳', dial: '+84', name: 'Vietnam', minDigits: 9, maxDigits: 10, placeholder: '912345678' },
  { iso: 'KR', flag: '🇰🇷', dial: '+82', name: 'South Korea', minDigits: 9, maxDigits: 10, placeholder: '1012345678' },
  { iso: 'CN', flag: '🇨🇳', dial: '+86', name: 'China', minDigits: 11, maxDigits: 11, placeholder: '13812345678' },
  { iso: 'HK', flag: '🇭🇰', dial: '+852', name: 'Hong Kong', minDigits: 8, maxDigits: 8, placeholder: '51234567' },
  { iso: 'TW', flag: '🇹🇼', dial: '+886', name: 'Taiwan', minDigits: 9, maxDigits: 9, placeholder: '912345678' },
  { iso: 'QA', flag: '🇶🇦', dial: '+974', name: 'Qatar', minDigits: 8, maxDigits: 8, placeholder: '55123456' },
  { iso: 'KW', flag: '🇰🇼', dial: '+965', name: 'Kuwait', minDigits: 8, maxDigits: 8, placeholder: '50123456' },
  { iso: 'OM', flag: '🇴🇲', dial: '+968', name: 'Oman', minDigits: 8, maxDigits: 8, placeholder: '91234567' },
  { iso: 'BH', flag: '🇧🇭', dial: '+973', name: 'Bahrain', minDigits: 8, maxDigits: 8, placeholder: '36123456' },
  { iso: 'TR', flag: '🇹🇷', dial: '+90', name: 'Turkey', minDigits: 10, maxDigits: 10, placeholder: '5012345678' },
  { iso: 'RU', flag: '🇷🇺', dial: '+7', name: 'Russia', minDigits: 10, maxDigits: 10, placeholder: '9123456789' },
  { iso: 'UA', flag: '🇺🇦', dial: '+380', name: 'Ukraine', minDigits: 9, maxDigits: 9, placeholder: '501234567' },
  { iso: 'IT', flag: '🇮🇹', dial: '+39', name: 'Italy', minDigits: 9, maxDigits: 10, placeholder: '3123456789' },
  { iso: 'ES', flag: '🇪🇸', dial: '+34', name: 'Spain', minDigits: 9, maxDigits: 9, placeholder: '612345678' },
  { iso: 'NL', flag: '🇳🇱', dial: '+31', name: 'Netherlands', minDigits: 9, maxDigits: 9, placeholder: '612345678' },
  { iso: 'SE', flag: '🇸🇪', dial: '+46', name: 'Sweden', minDigits: 9, maxDigits: 9, placeholder: '701234567' },
  { iso: 'NO', flag: '🇳🇴', dial: '+47', name: 'Norway', minDigits: 8, maxDigits: 8, placeholder: '41234567' },
  { iso: 'CH', flag: '🇨🇭', dial: '+41', name: 'Switzerland', minDigits: 9, maxDigits: 9, placeholder: '781234567' },
  { iso: 'PL', flag: '🇵🇱', dial: '+48', name: 'Poland', minDigits: 9, maxDigits: 9, placeholder: '501234567' },
  { iso: 'IE', flag: '🇮🇪', dial: '+353', name: 'Ireland', minDigits: 9, maxDigits: 9, placeholder: '871234567' },
  { iso: 'ZA', flag: '🇿🇦', dial: '+27', name: 'South Africa', minDigits: 9, maxDigits: 9, placeholder: '712345678' },
  { iso: 'NG', flag: '🇳🇬', dial: '+234', name: 'Nigeria', minDigits: 10, maxDigits: 10, placeholder: '8021234567' },
  { iso: 'EG', flag: '🇪🇬', dial: '+20', name: 'Egypt', minDigits: 10, maxDigits: 10, placeholder: '1001234567' },
  { iso: 'KE', flag: '🇰🇪', dial: '+254', name: 'Kenya', minDigits: 9, maxDigits: 9, placeholder: '712345678' },
  { iso: 'MX', flag: '🇲🇽', dial: '+52', name: 'Mexico', minDigits: 10, maxDigits: 10, placeholder: '5512345678' },
  { iso: 'AR', flag: '🇦🇷', dial: '+54', name: 'Argentina', minDigits: 10, maxDigits: 10, placeholder: '9112345678' },
  { iso: 'NZ', flag: '🇳🇿', dial: '+64', name: 'New Zealand', minDigits: 8, maxDigits: 10, placeholder: '211234567' },
];

export function CartDrawer({
  open,
  entries,
  orders = [],
  initialTab = 'cart',
  copyOverrides,
  onClose,
  onUpdateQty,
  onRemove,
  onClearCart,
  onOrderSubmitted,
  onDeleteOrder,
  onDeleteSelectedOrders,
  onClearOrders,
}: CartDrawerProps) {
  const effectiveDiscordInvite =
    copyOverrides?.discordInviteUrl?.trim() || OFFICIAL_DISCORD_INVITE;
  const effectiveDirectDiscordUrl =
    copyOverrides?.directDiscordUrl?.trim() || effectiveDiscordInvite;
  const effectiveYoutubeUrl =
    copyOverrides?.youtubeUrl?.trim() || YOUTUBE_CHANNEL_URL;
  const effectiveEmailAddress =
    copyOverrides?.emailAddress?.trim() || CONTACT_EMAIL;

  const [drawerTab, setDrawerTab] = useState<'cart' | 'orders'>(initialTab);
  const [editOrdersMode, setEditOrdersMode] = useState(false);
  const [selectedOrderKeys, setSelectedOrderKeys] = useState<string[]>([]);
  const [confirmDeleteSelectedOrders, setConfirmDeleteSelectedOrders] = useState(false);
  const [copiedOrderCardKey, setCopiedOrderCardKey] = useState<string | null>(null);
  const [downloadingCardKey, setDownloadingCardKey] = useState<string | null>(null);
  const [downloadedCardKey, setDownloadedCardKey] = useState<string | null>(null);
  const [selectedBudgetPreset, setSelectedBudgetPreset] = useState<string>('Match Estimate');
  const [customBudget, setCustomBudget] = useState('');
  const [fullName, setFullName] = useState('');
  const [discordUser, setDiscordUser] = useState('');
  const [contactMode, setContactMode] = useState<'whatsapp' | 'email'>('whatsapp');
  const [countryIso, setCountryIso] = useState<string>('IN');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [notes, setNotes] = useState('');

  const selectedCountry =
    COUNTRY_CODES.find((c) => c.iso === countryIso) ?? COUNTRY_CODES[0];

  const sanitizePhoneInput = (raw: string, country: CountryCodeOption) => {
    const trimmed = raw.trim();
    const dialDigits = country.dial.replace('+', '');
    let digits = trimmed.replace(/\D/g, '');
    // Strip duplicate country calling code only when pasted with leading '+' or exceeding max length
    if (
      (trimmed.startsWith('+') && digits.startsWith(dialDigits)) ||
      (digits.startsWith(dialDigits) && digits.length > country.maxDigits)
    ) {
      digits = digits.slice(dialDigits.length);
    }
    return digits.slice(0, country.maxDigits);
  };
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedNotice, setBlockedNotice] = useState<{
    message: string;
    reason?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSec, setCooldownSec] = useState<number>(() =>
    Math.ceil(getCheckoutCooldownRemainingMs() / 1000)
  );
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [celebrationPhase, setCelebrationPhase] = useState<'idle' | 'splash' | 'exiting'>('idle');
  const celebrationTimersRef = useRef<number[]>([]);
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [receiptDownloaded, setReceiptDownloaded] = useState(false);

  const clearCelebrationTimers = () => {
    for (const id of celebrationTimersRef.current) {
      window.clearTimeout(id);
    }
    celebrationTimersRef.current = [];
  };

  const startCelebrationSequence = () => {
    clearCelebrationTimers();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const splashHoldMs = prefersReduced ? 360 : 2450;
    const exitDurationMs = prefersReduced ? 0 : 450;

    setCelebrationPhase('splash');
    // Fire signature 3-part UPI / Instamart chime at the exact instant the checkmark popout animates in
    playOrderSuccessSFX();
    const exitTimer = window.setTimeout(() => {
      if (exitDurationMs === 0) {
        setCelebrationPhase('idle');
        return;
      }
      setCelebrationPhase('exiting');
      const doneTimer = window.setTimeout(() => {
        setCelebrationPhase('idle');
      }, exitDurationMs);
      celebrationTimersRef.current.push(doneTimer);
    }, splashHoldMs);
    celebrationTimersRef.current.push(exitTimer);
  };

  const subtotal = entries.reduce(
    (sum, entry) => sum + entry.item.price * entry.quantity,
    0
  );
  const hasFreeOrRequest = entries.some((entry) => entry.item.price === 0);
  const itemCount = entries.reduce((sum, entry) => sum + entry.quantity, 0);

  const resolvedBudgetLabel = customBudget.trim()
    ? `₹${customBudget.trim().replace(/^₹\s*/, '')}`
    : selectedBudgetPreset === 'Match Estimate'
    ? 'Matches Estimate'
    : selectedBudgetPreset;

  const keyedOrders = useMemo(
    () => orders.map((order, idx) => ({ order, key: getPastOrderKey(order, idx) })),
    [orders]
  );

  const allOrdersSelected =
    keyedOrders.length > 0 && selectedOrderKeys.length === keyedOrders.length;

  useEffect(() => {
    if (open) {
      setDrawerTab(initialTab);
    } else {
      setEditOrdersMode(false);
      setSelectedOrderKeys([]);
      setConfirmDeleteSelectedOrders(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    const valid = new Set(keyedOrders.map((entry) => entry.key));
    setSelectedOrderKeys((prev) => prev.filter((k) => valid.has(k)));
    if (keyedOrders.length === 0) {
      setEditOrdersMode(false);
      setConfirmDeleteSelectedOrders(false);
    }
  }, [keyedOrders]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && celebrationPhase === 'idle') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, celebrationPhase]);

  const handleClose = () => {
    if (celebrationPhase !== 'idle') return;
    setErrorMsg(null);
    setBlockedNotice(null);
    onClose();
  };

  const toggleSelectOrderKey = (key: string) => {
    setConfirmDeleteSelectedOrders(false);
    setSelectedOrderKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleSelectAllOrders = () => {
    setConfirmDeleteSelectedOrders(false);
    if (allOrdersSelected) {
      setSelectedOrderKeys([]);
    } else {
      setSelectedOrderKeys(keyedOrders.map((entry) => entry.key));
    }
  };

  const handleCopyCardOrderId = async (order: PastOrder, key: string) => {
    try {
      await navigator.clipboard.writeText(`${order.orderRef} (${order.orderId})`);
      setCopiedOrderCardKey(key);
      window.setTimeout(
        () => setCopiedOrderCardKey((prev) => (prev === key ? null : prev)),
        1800
      );
    } catch {
      setCopiedOrderCardKey(null);
    }
  };

  const handleDownloadCardReceipt = async (order: PastOrder, key: string) => {
    if (downloadingCardKey) return;
    setDownloadingCardKey(key);
    try {
      const totalCount =
        order.itemCount ??
        order.items.reduce((sum, item) => sum + item.quantity, 0);
      await downloadReceiptPng({
        orderRef: order.orderRef,
        orderId: order.orderId,
        clientName: order.clientName,
        discordTag: order.discordHandle,
        contact: order.contact || order.discordHandle,
        totalLabel: order.estimatedTotal,
        budgetLabel: order.yourBudget,
        items: order.items,
        itemCount: totalCount,
        notes: order.notes,
        timestampIso: order.date,
        discordOk: order.discordOk ?? true,
        emailOk: order.emailOk ?? true,
      });
      setDownloadedCardKey(key);
      window.setTimeout(() => {
        setDownloadedCardKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setDownloadedCardKey(null);
    } finally {
      setDownloadingCardKey(null);
    }
  };

  const resetConfirmation = () => {
    clearCelebrationTimers();
    setCelebrationPhase('idle');
    setConfirmation((prev) => {
      if (prev?.receiptPreviewUrl) {
        URL.revokeObjectURL(prev.receiptPreviewUrl);
      }
      return null;
    });
    setErrorMsg(null);
    setBlockedNotice(null);
    setCopiedRef(false);
    setCopiedSummary(false);
    setDownloadingReceipt(false);
    setReceiptDownloaded(false);
  };

  useEffect(() => {
    return () => {
      clearCelebrationTimers();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (confirmation?.receiptPreviewUrl) {
        URL.revokeObjectURL(confirmation.receiptPreviewUrl);
      }
    };
  }, [confirmation?.receiptPreviewUrl]);

  useEffect(() => {
    if (!open) return;
    setCooldownSec(Math.ceil(getCheckoutCooldownRemainingMs() / 1000));
  }, [open]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec(Math.ceil(getCheckoutCooldownRemainingMs() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    unlockOrderSuccessAudio();
    setErrorMsg(null);
    setBlockedNotice(null);

    const remainingMs = getCheckoutCooldownRemainingMs();
    if (remainingMs > 0) {
      const secs = Math.ceil(remainingMs / 1000);
      setCooldownSec(secs);
      setErrorMsg(`Please wait ${secs}s before submitting another order.`);
      return;
    }

    if (entries.length === 0) {
      setErrorMsg('Add at least one service, pack, or request to your cart.');
      return;
    }

    const trimmedName = sanitizeTextInput(fullName, 100);
    const trimmedDiscord = sanitizeDiscordHandle(discordUser);
    const trimmedNotes = sanitizeTextInput(notes, 1000);

    if (!trimmedName) {
      setErrorMsg('Please enter your name or creator name.');
      return;
    }
    if (!trimmedDiscord) {
      setErrorMsg('Please enter your Discord username so we can reach you.');
      return;
    }

    let trimmedContact = '';
    let rawPhoneForBlock = '';
    let rawEmailForBlock = '';
    if (contactMode === 'whatsapp') {
      const phoneDigits = whatsappNumber.replace(/\D/g, '');
      if (
        phoneDigits.length < selectedCountry.minDigits ||
        phoneDigits.length > selectedCountry.maxDigits
      ) {
        const expectedLen =
          selectedCountry.minDigits === selectedCountry.maxDigits
            ? `${selectedCountry.minDigits}`
            : `${selectedCountry.minDigits}–${selectedCountry.maxDigits}`;
        setErrorMsg(
          `Please enter a valid ${expectedLen}-digit WhatsApp number for ${selectedCountry.dial} (${selectedCountry.iso})`
        );
        return;
      }
      rawPhoneForBlock = phoneDigits;
      trimmedContact = sanitizeContactInput(`WhatsApp: ${selectedCountry.dial} ${phoneDigits}`);
    } else {
      const cleanEmail = sanitizeContactInput(contactEmail);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      rawEmailForBlock = cleanEmail;
      trimmedContact = `Email: ${cleanEmail}`;
    }

    setSubmitting(true);

    try {
    const clientUid = getOrCreateClientUid();
    const blockStatus = await checkBlockedUserForCheckout({
      clientUid,
      discordHandle: trimmedDiscord,
      contact: trimmedContact,
      rawPhone: rawPhoneForBlock,
      rawEmail: rawEmailForBlock,
    });
    if (blockStatus.blocked) {
      setBlockedNotice({
        message:
          'Order Access Restricted — Your account or handle has been blocked by Nix Network.',
        reason: blockStatus.reason,
      });
      return;
    }

    const orderRef = `NX-${Math.floor(10000 + Math.random() * 90000)}`;
    const randomAlphaNum = Math.random().toString(36).slice(2, 7).toUpperCase();
    const orderId = `#ORD-${randomAlphaNum}`;
    const displayDiscord = trimmedDiscord.startsWith('@')
      ? trimmedDiscord
      : `@${trimmedDiscord}`;
    const timestampIso = new Date().toISOString();
    const totalAmountStr = subtotal.toLocaleString('en-IN');
    const formattedTotal =
      subtotal > 0
        ? hasFreeOrRequest
          ? `${formatInr(subtotal)} + Free/Request items`
          : formatInr(subtotal)
        : '₹0 (Free / Link Request)';

    const receiptItemsSnapshot: ReceiptLineItem[] = entries.map((entry) => ({
      itemId: entry.item.id,
      title: entry.item.title,
      category: entry.item.category,
      quantity: entry.quantity,
      amountLabel: entry.item.isRequestOnly
        ? 'Free Request'
        : entry.item.isFreeDrop
        ? 'FREE DROP (₹0)'
        : entry.item.isFree
        ? 'FREE'
        : formatInr(entry.item.price * entry.quantity),
    }));

    // Escape backticks so user input cannot break Discord markdown blocks
    const safeDiscord = displayDiscord.replace(/`/g, '');
    const safeContact = trimmedContact.replace(/`/g, '');
    const safeBudget = resolvedBudgetLabel.replace(/`/g, '');
    const quotedBrief = (trimmedNotes || 'No additional notes provided.')
      .slice(0, 980)
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');

    const receiptRows = entries.map((entry) => {
      const unitText = entry.item.isRequestOnly
        ? 'REQUEST'
        : entry.item.isFreeDrop
        ? 'FREE DROP (₹0)'
        : entry.item.isFree
        ? 'FREE'
        : `₹${(entry.item.price * entry.quantity).toLocaleString('en-IN')}`;
      const qtySuffix = ` x${entry.quantity}`;
      const maxTitleLen = Math.max(12, 34 - qtySuffix.length);
      const cleanTitle =
        entry.item.title.length > maxTitleLen
          ? `${entry.item.title.slice(0, maxTitleLen - 1)}…`
          : entry.item.title;
      const leftCol = `${cleanTitle}${qtySuffix}`.padEnd(36, ' ');
      return `${leftCol} ${unitText.padStart(9, ' ')}`;
    });

    const receiptMaxInnerLen = 1000;
    let receiptBody = receiptRows.join('\n');
    if (receiptBody.length > receiptMaxInnerLen) {
      receiptBody = `${receiptBody.slice(0, receiptMaxInnerLen - 18)}\n… (more items)`;
    }

    const discordPayload = {
      username: 'Nix Network • Order Desk',
      content: '🔔 **Incoming Client Order** • @here — Action Required!',
      allowed_mentions: {
        parse: ['everyone'],
      },
      embeds: [
        {
          color: 65416,
          author: {
            name: 'NIX NETWORK • OFFICIAL ORDER RECEIPT',
          },
          title: `🧾 Invoice #${orderRef}`,
          description:
            'A new client has submitted a project/asset request from the Nix Network storefront. Review the breakdown below and reach out promptly.\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
          fields: [
            {
              name: '👤 Client Name',
              value: `**${trimmedName.slice(0, 200)}**`,
              inline: true,
            },
            {
              name: '🎮 Discord Handle',
              value: `\`${safeDiscord.slice(0, 120)}\``,
              inline: true,
            },
            {
              name: '📱 WhatsApp / Email',
              value: `\`${safeContact.slice(0, 200)}\``,
              inline: false,
            },
            {
              name: `🛒 Ordered Services & Packs (${itemCount} ${
                itemCount === 1 ? 'Item' : 'Items'
              })`,
              value: `\`\`\`txt\n${receiptBody}\n\`\`\``,
              inline: false,
            },
            {
              name: '💰 Base Estimate',
              value: `\`\`\`fix\n₹${totalAmountStr} INR\n\`\`\``,
              inline: true,
            },
            {
              name: '🎯 Client Budget',
              value: `\`\`\`yaml\n${safeBudget.slice(0, 120)}\n\`\`\``,
              inline: true,
            },
            {
              name: '⚡ Order Status',
              value: '```ini\n[ PENDING REVIEW ]\n```',
              inline: false,
            },
            {
              name: '📝 Project Brief & Requirements',
              value: quotedBrief,
              inline: false,
            },
            {
              name: '🔗 Quick Actions',
              value: `[Open Discord Server](${OFFICIAL_DISCORD_INVITE}) • Reply via DM to \`${safeDiscord.slice(0, 120)}\``,
              inline: false,
            },
          ],
          timestamp: timestampIso,
          footer: {
            text: 'Nix Network • Creative • Digital • Strategy',
          },
        },
      ],
    };

    const receiptFileName = `Nix-Network-Receipt-${orderRef}.png`;

    // Build multipart/form-data payload metadata for Official Discord Receipts Webhook
    const itemizedLines = entries
      .map((entry) => {
        const linePrice = entry.item.isRequestOnly
          ? 'Free Request'
          : entry.item.isFreeDrop
          ? 'FREE DROP (₹0)'
          : entry.item.isFree
          ? 'FREE'
          : `₹${(entry.item.price * entry.quantity).toLocaleString('en-IN')}`;
        return `• **[${entry.item.category}]** ${entry.item.title} ×${entry.quantity} — **${linePrice}**`;
      })
      .join('\n');

    const briefBlock = (trimmedNotes || 'No extra notes provided')
      .slice(0, 900)
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');

    const receiptDescription = [
      '**👤 CLIENT DETAILS**',
      `> **Name:** ${trimmedName.slice(0, 200)}`,
      `> **Discord:** \`${safeDiscord.slice(0, 120)}\``,
      `> **Contact:** \`${safeContact.slice(0, 200)}\``,
      '',
      '**📦 ORDERED ITEMS & CATEGORIES**',
      itemizedLines,
      '',
      '**💰 BILLING & BUDGET**',
      `> **Estimated Total:** \`₹${totalAmountStr}\``,
      `> **Client Budget:** \`${safeBudget.slice(0, 120)}\``,
      '',
      '**📝 PROJECT BRIEF**',
      briefBlock,
    ]
      .join('\n')
      .slice(0, 4000);

    // Build clean JSON AJAX payload for Gmail (FormSubmit)
    const emailItemizedList = entries
      .map((entry) => {
        const linePrice = entry.item.isRequestOnly
          ? 'Free Request'
          : entry.item.isFreeDrop
          ? 'FREE DROP (₹0)'
          : entry.item.isFree
          ? 'FREE'
          : `₹${(entry.item.price * entry.quantity).toLocaleString('en-IN')}`;
        return `[${entry.item.category}] ${entry.item.title} ×${entry.quantity} — ${linePrice}`;
      })
      .join('\n');

    const emailPayload = {
      _subject: `🧾 Nix Network Order & Receipt — ${orderRef} (${orderId})`,
      _template: 'table',
      _captcha: 'false',
      'Order Reference': orderRef,
      'Order ID': orderId,
      'Client Name': trimmedName,
      'Discord Handle': displayDiscord,
      'Client Contact': trimmedContact,
      'Ordered Items & Categories': emailItemizedList,
      'Estimated Total': `₹${totalAmountStr}`,
      'Client Budget': resolvedBudgetLabel,
      'Project Notes': trimmedNotes || 'None',
    };

    // Configure Telegram Bot (@nixnetworkofficial_bot) single merged alert + direct action links
    const TELEGRAM_BOT_TOKEN = '9019188976:AAHOKvluthDsHOdqV_vRz7qBDWijEnMe7VY';
    const TELEGRAM_CHAT_ID = '9059839295';

    const escapeTelegramHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const siteOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin.replace(/\/+$/, '')
        : 'https://nixnetwork.app';
    const encodedOrderRef = encodeURIComponent(orderRef);
    const claimOrderUrl = `${siteOrigin}/?deskOrder=${encodedOrderRef}&intent=claim`;
    const rejectOrderUrl = `${siteOrigin}/?deskOrder=${encodedOrderRef}&intent=reject`;
    const manageOrderUrl = `${siteOrigin}/?deskOrder=${encodedOrderRef}&intent=manage`;

    const actionLinksBlock = [
      '',
      '⚡ <b>QUICK OWNER ACTIONS:</b>',
      `<a href="${escapeTelegramHtml(claimOrderUrl)}">✅ Accept / Claim</a>  •  <a href="${escapeTelegramHtml(rejectOrderUrl)}">❌ Reject Order</a>`,
      `<a href="${escapeTelegramHtml(manageOrderUrl)}">🧭 Open Full Order Desk</a>`,
    ].join('\n');

    const telegramReplyMarkup = siteOrigin.startsWith('https://')
      ? {
          inline_keyboard: [
            [
              { text: '✅ Accept / Claim', url: claimOrderUrl },
              { text: '❌ Reject Order', url: rejectOrderUrl },
            ],
            [{ text: '🧭 Open Full Order Desk', url: manageOrderUrl }],
          ],
        }
      : null;

    const buildTelegramCaption = (itemsList: string, briefText: string) =>
      [
        '🟢 <b>NIX NETWORK • NEW ORDER</b>',
        '━━━━━━━━━━━━━━━━━━',
        `🧾 <b>Ref:</b> <code>${escapeTelegramHtml(orderRef)}</code>  |  <b>ID:</b> <code>${escapeTelegramHtml(orderId)}</code>`,
        `👤 <b>Client:</b> ${escapeTelegramHtml(trimmedName)}`,
        `💬 <b>Discord:</b> <code>${escapeTelegramHtml(displayDiscord)}</code>`,
        `📩 <b>Contact:</b> <code>${escapeTelegramHtml(trimmedContact)}</code>`,
        '',
        '📦 <b>ITEMS &amp; CATEGORIES:</b>',
        itemsList,
        '',
        `💰 <b>Total:</b> <code>₹${escapeTelegramHtml(totalAmountStr)}</code>`,
        `🎯 <b>Budget:</b> <code>${escapeTelegramHtml(resolvedBudgetLabel)}</code>`,
        `📝 <b>Brief:</b> ${escapeTelegramHtml(briefText)}`,
        actionLinksBlock,
      ].join('\n');

    const telegramItemLines = entries.map((entry) => {
      const linePrice = entry.item.isRequestOnly
        ? 'Free Request'
        : entry.item.isFreeDrop
        ? 'FREE DROP (₹0)'
        : entry.item.isFree
        ? 'FREE'
        : `₹${(entry.item.price * entry.quantity).toLocaleString('en-IN')}`;
      return `• <b>[${escapeTelegramHtml(entry.item.category)}]</b> ${escapeTelegramHtml(entry.item.title)} ×${entry.quantity} — <b>${linePrice}</b>`;
    });

    const rawBrief = (trimmedNotes || 'None').replace(/\s+/g, ' ').trim();
    let telegramBrief = rawBrief.slice(0, 180);
    let telegramItemsText = telegramItemLines.join('\n');
    let telegramCaption = buildTelegramCaption(telegramItemsText, telegramBrief);

    if (telegramCaption.length > 985) {
      telegramBrief = telegramBrief.slice(0, 75) + (rawBrief.length > 75 ? '…' : '');
      telegramCaption = buildTelegramCaption(telegramItemsText, telegramBrief);
    }
    if (telegramCaption.length > 985) {
      const kept: string[] = [];
      for (const line of telegramItemLines) {
        const candidate = [
          ...kept,
          line,
          `• <i>+${telegramItemLines.length - kept.length - 1} more item(s)</i>`,
        ].join('\n');
        if (buildTelegramCaption(candidate, telegramBrief).length <= 980) {
          kept.push(line);
        } else {
          break;
        }
      }
      const remaining = telegramItemLines.length - kept.length;
      if (remaining > 0) {
        kept.push(`• <i>+${remaining} more item(s) (see PNG receipt)</i>`);
      }
      telegramItemsText = kept.join('\n');
      telegramCaption = buildTelegramCaption(telegramItemsText, telegramBrief);
    }

    const initialTracking = createInitialTrackingMeta(timestampIso, {
      discordOk: true,
      telegramOk: true,
      emailOk: true,
      emailTarget: effectiveEmailAddress,
    });

    const resolvedTimerHours = copyOverrides?.orderTimerHours ?? 24;
    const createdOrder: PastOrder = {
      orderRef,
      orderId,
      date: timestampIso,
      status: 'Order Logged',
      lifecycle: 'Order Placed',
      tracking: initialTracking,
      clientName: trimmedName,
      discordHandle: displayDiscord,
      contact: trimmedContact,
      clientUid,
      timerHours: resolvedTimerHours,
      items: receiptItemsSnapshot,
      itemCount,
      estimatedTotal: formattedTotal,
      yourBudget: resolvedBudgetLabel,
      notes: trimmedNotes,
      discordOk: true,
      emailOk: true,
    };

    // Save order immediately to Past Orders history (localStorage) & sync live to Firebase RTDB
    markCheckoutSubmittedNow();
    setCooldownSec(Math.ceil(CHECKOUT_COOLDOWN_MS / 1000));
    onOrderSubmitted?.(createdOrder);
    void pushOrderToFirebase(createdOrder, resolvedTimerHours);

    // Clear cart & start Stage 1 celebration IMMEDIATELY without blocking main thread
    onClearCart();
    setSelectedBudgetPreset('Match Estimate');
    setCustomBudget('');
    setFullName('');
    setDiscordUser('');
    setWhatsappNumber('');
    setContactEmail('');
    setNotes('');

    setConfirmation({
      orderRef,
      orderId,
      clientName: trimmedName,
      discordTag: displayDiscord,
      contact: trimmedContact,
      totalLabel: formattedTotal,
      budgetLabel: resolvedBudgetLabel,
      items: receiptItemsSnapshot,
      itemCount,
      notes: trimmedNotes,
      timestampIso,
      receiptPreviewUrl: null,
      receiptBlob: null,
    });
    startCelebrationSequence();

    // Generate high-res PNG receipt lazily after the splash paints, then fire background notifications
    window.setTimeout(() => {
      void (async () => {
        let receiptBlob: Blob | null = null;
        try {
          receiptBlob = await generateReceiptPngBlob({
            orderRef,
            orderId,
            clientName: trimmedName,
            discordTag: displayDiscord,
            contact: trimmedContact,
            totalLabel: formattedTotal,
            budgetLabel: resolvedBudgetLabel,
            items: receiptItemsSnapshot,
            itemCount,
            notes: trimmedNotes,
            timestampIso,
            discordOk: true,
            emailOk: true,
          });
        } catch {
          receiptBlob = null;
        }

        if (receiptBlob) {
          const lazyUrl = URL.createObjectURL(receiptBlob);
          setConfirmation((prev) =>
            prev && prev.orderRef === orderRef
              ? { ...prev, receiptBlob, receiptPreviewUrl: lazyUrl }
              : prev
          );
        }

        const receiptsEmbedPayload = {
          username: 'Nix Network • Order Receipts',
          content: `🟢 **NEW ORDER CONFIRMED** • \`#${orderRef}\``,
          embeds: [
            {
              color: 65416,
              author: {
                name: 'NIX NETWORK • OFFICIAL ORDER RECEIPT',
              },
              title: `🧾 Invoice #${orderRef}  |  ${orderId}`,
              description: receiptDescription,
              ...(receiptBlob
                ? {
                    image: {
                      url: `attachment://${receiptFileName}`,
                    },
                  }
                : {}),
              timestamp: timestampIso,
              footer: {
                text: 'Nix Network • Creative • Digital • Strategy',
              },
            },
          ],
        };

        const receiptsFormData = new FormData();
        receiptsFormData.append('payload_json', JSON.stringify(receiptsEmbedPayload));
        if (receiptBlob) {
          receiptsFormData.append('files[0]', receiptBlob, receiptFileName);
        }

        const telegramFormData = new FormData();
        telegramFormData.append('chat_id', TELEGRAM_CHAT_ID);
        telegramFormData.append('parse_mode', 'HTML');
        telegramFormData.append('caption', telegramCaption);
        if (telegramReplyMarkup) {
          telegramFormData.append('reply_markup', JSON.stringify(telegramReplyMarkup));
        }
        if (receiptBlob) {
          telegramFormData.append('photo', receiptBlob, receiptFileName);
        }

        const dispatchResults = await Promise.allSettled([
          fetchWithTimeout(
            DISCORD_WEBHOOK_URL,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(discordPayload),
            },
            5000
          ),
          fetchWithTimeout(
            DISCORD_RECEIPTS_WEBHOOK_URL,
            {
              method: 'POST',
              body: receiptsFormData,
            },
            5000
          ),
          fetchWithTimeout(
            FORMSUBMIT_EMAIL_ENDPOINT,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(emailPayload),
            },
            5000
          ),
          receiptBlob
            ? fetchWithTimeout(
                `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendPhoto`,
                {
                  method: 'POST',
                  body: telegramFormData,
                },
                5000
              )
            : fetchWithTimeout(
                `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    chat_id: TELEGRAM_CHAT_ID,
                    parse_mode: 'HTML',
                    disable_web_page_preview: true,
                    text: telegramCaption,
                    ...(telegramReplyMarkup ? { reply_markup: telegramReplyMarkup } : {}),
                  }),
                },
                5000
              ),
        ]);

        const discordOk =
          dispatchResults[0].status === 'fulfilled' ||
          dispatchResults[1].status === 'fulfilled';
        const emailOk = dispatchResults[2].status === 'fulfilled';
        const telegramOk = dispatchResults[3].status === 'fulfilled';

        const dispatchedAtIso = new Date().toISOString();
        updateOrderChannelDispatches(orderRef, orderId, {
          discordOk,
          telegramOk,
          emailOk,
          dispatchedAt: dispatchedAtIso,
          emailTarget: effectiveEmailAddress,
        });
        void patchOrderInFirebase(orderRef, {
          channels: {
            discord: discordOk ? 'Dropped' : 'Failed',
            telegram: telegramOk ? 'Dropped' : 'Failed',
            gmail: emailOk ? 'Reached' : 'Failed',
          },
          updatedAt: dispatchedAtIso,
        });
      })();
    }, 40);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyOrderSummary = async () => {
    if (!confirmation) return;
    const itemLines = confirmation.items
      .map(
        (item) =>
          `- [${item.category}] ${item.title} x${item.quantity} (${item.amountLabel})`
      )
      .join('\n');
    const summaryText = [
      'NIX NETWORK • OFFICIAL ORDER SUMMARY',
      `Order Reference: ${confirmation.orderRef}`,
      `Order ID: ${confirmation.orderId}`,
      `Client: ${confirmation.clientName} (${confirmation.discordTag})`,
      `Contact: ${confirmation.contact}`,
      '',
      'Ordered Items:',
      itemLines,
      '',
      `Estimated Total: ${confirmation.totalLabel}`,
      `Your Budget: ${confirmation.budgetLabel}`,
      confirmation.notes ? `Notes: ${confirmation.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setCopiedSummary(false);
    }
  };

  const handleCopyOrderRef = async () => {
    if (!confirmation) return;
    try {
      await navigator.clipboard.writeText(confirmation.orderRef);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      setCopiedRef(false);
    }
  };

  const handleDownloadReceipt = async () => {
    if (!confirmation || downloadingReceipt) return;
    setDownloadingReceipt(true);
    try {
      if (confirmation.receiptBlob) {
        const url = URL.createObjectURL(confirmation.receiptBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Nix-Network-Receipt-${confirmation.orderRef}.png`;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await downloadReceiptPng({
          orderRef: confirmation.orderRef,
          orderId: confirmation.orderId,
          clientName: confirmation.clientName,
          discordTag: confirmation.discordTag,
          contact: confirmation.contact,
          totalLabel: confirmation.totalLabel,
          budgetLabel: confirmation.budgetLabel,
          items: confirmation.items,
          itemCount: confirmation.itemCount,
          notes: confirmation.notes,
          timestampIso: confirmation.timestampIso,
          discordOk: true,
          emailOk: true,
        });
      }
      setReceiptDownloaded(true);
      setTimeout(() => setReceiptDownloaded(false), 2200);
    } catch {
      setReceiptDownloaded(false);
    } finally {
      setDownloadingReceipt(false);
    }
  };

  const { mounted, closing } = useAnimatedPresence(open, 300);

  if (!mounted) return null;

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-50 flex justify-end bg-black/85`}
      role="dialog"
      aria-modal="true"
      aria-label="Your Cart"
      onClick={handleClose}
    >
      <aside
        className={`${
          closing ? 'nix-drawer-slide-out' : 'nix-drawer-slide'
        } flex h-full w-full max-w-[460px] flex-col border-l border-[#18181b] bg-[#040605] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Sleek Sticky Header + Segmented Switcher */}
        <div className="sticky top-0 z-10 border-b border-[#18181b] bg-[#080B0A]/95 px-5 py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#00ff88]/25 bg-[#00ff88]/10 text-[#00ff88] shrink-0">
                {drawerTab === 'orders' ? (
                  <OrderReceiptIcon className="h-4 w-4" />
                ) : (
                  <ShoppingCart className="h-4 w-4" />
                )}
              </span>
              <h2 className="text-base font-bold tracking-tight text-white truncate">
                {drawerTab === 'orders'
                  ? 'Your Orders'
                  : copyOverrides?.cartTitle || 'Your Cart'}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {drawerTab === 'cart' && !confirmation && entries.length > 0 && (
                <button
                  type="button"
                  onClick={onClearCart}
                  className="btn-tactile rounded-lg border border-[#18181b] bg-[#080808] px-2.5 py-1.5 text-xs font-medium text-[#a1a1aa] hover:border-red-500/30 hover:text-red-300"
                >
                  Clear
                </button>
              )}

              {drawerTab === 'orders' && orders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditOrdersMode((prev) => !prev);
                    setSelectedOrderKeys([]);
                    setConfirmDeleteSelectedOrders(false);
                  }}
                  className={`btn-tactile rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    editOrdersMode
                      ? 'border-[#00E676] bg-[#00E676] text-black'
                      : 'border-[#27272a] bg-black text-white hover:border-[#00E676]/50 hover:text-[#00E676]'
                  }`}
                >
                  {editOrdersMode ? 'Done' : 'Edit Orders'}
                </button>
              )}

              <button
                type="button"
                onClick={handleClose}
                className="btn-tactile inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-[#18181b] bg-[#080808] text-[#a1a1aa] hover:border-[#27272a] hover:text-white"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Segmented Switcher: Cart (N) | Your Orders (N) */}
          <div
            role="tablist"
            aria-label="Cart and Orders Switcher"
            className="relative grid grid-cols-2 rounded-xl border border-[#18181b] bg-black p-1"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-[#00E676] transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform:
                  drawerTab === 'orders'
                    ? 'translate3d(100%, 0, 0)'
                    : 'translate3d(0%, 0, 0)',
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'cart'}
              onClick={() => setDrawerTab('cart')}
              className={`relative z-10 inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
                drawerTab === 'cart' ? 'text-black' : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              <span>Cart</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  drawerTab === 'cart' ? 'text-black/80' : 'text-[#71717a]'
                }`}
              >
                ({itemCount})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'orders'}
              onClick={() => setDrawerTab('orders')}
              className={`relative z-10 inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
                drawerTab === 'orders' ? 'text-black' : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              <span>Your Orders</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  drawerTab === 'orders' ? 'text-black/80' : 'text-[#71717a]'
                }`}
              >
                ({orders.length})
              </span>
            </button>
          </div>

          {/* Edit Orders Bulk Selection Bar */}
          {drawerTab === 'orders' && editOrdersMode && orders.length > 0 && (
            <div className="nix-accordion-in rounded-xl border border-[#00E676]/25 bg-black p-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSelectAllOrders}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#00E676]/50"
              >
                {allOrdersSelected ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[#00E676]" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-[#71717a]" />
                )}
                <span>{allOrdersSelected ? 'Deselect All' : 'Select All'}</span>
              </button>

              <div className="flex items-center gap-1.5">
                {confirmDeleteSelectedOrders && selectedOrderKeys.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSelectedOrders?.(selectedOrderKeys);
                        setSelectedOrderKeys([]);
                        setConfirmDeleteSelectedOrders(false);
                      }}
                      className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-red-500/70 bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                    >
                      Confirm ({selectedOrderKeys.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSelectedOrders(false)}
                      className="btn-tactile rounded-lg border border-[#27272a] bg-[#080B0A] px-2 py-1.5 text-[11px] text-[#a1a1aa] hover:text-white"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={selectedOrderKeys.length === 0}
                    onClick={() => setConfirmDeleteSelectedOrders(true)}
                    className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-300 hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete Selected ({selectedOrderKeys.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Scroll Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {drawerTab === 'orders' ? (
            orders.length === 0 ? (
              <div className="nix-tab-panel flex flex-col items-center justify-center py-24 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#18181b] bg-[#080808] text-[#71717a]">
                  <OrderReceiptIcon className="h-6 w-6" />
                </div>
                <p className="mt-4 text-base font-bold text-white">
                  No applications placed yet
                </p>
                <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-[#a1a1aa]">
                  Submit an order in Your Cart to unlock real-time A-to-Z courier tracking, social dispatch logs &amp; direct desk links.
                </p>
                <button
                  type="button"
                  onClick={() => setDrawerTab('cart')}
                  className="btn-tactile mt-6 rounded-xl border border-[#00E676]/40 bg-[#00E676]/10 px-5 py-2.5 text-xs font-semibold text-[#00E676] hover:bg-[#00E676] hover:text-black"
                >
                  Go to Cart
                </button>
              </div>
            ) : (
              <div className="nix-tab-panel space-y-4">
                {keyedOrders.map(({ order, key }) => {
                  const isSelected = selectedOrderKeys.includes(key);
                  const lifecycle = normalizeOrderLifecycle(order.status, order.lifecycle);
                  const statusMeta = getLifecycleDisplayMeta(lifecycle);
                  const isCopiedId = copiedOrderCardKey === key;
                  const isDownloading = downloadingCardKey === key;
                  const isDownloaded = downloadedCardKey === key;

                  return (
                    <article
                      key={key}
                      className={`nix-cv-card rounded-2xl border bg-[#080B0A] p-4 space-y-3.5 transition-colors duration-150 ${
                        editOrdersMode && isSelected
                          ? 'border-[#00E676]/60 bg-[#0B120E]'
                          : 'border-[#18181b] hover:border-[#27272a]'
                      }`}
                    >
                      {/* Order Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {editOrdersMode && (
                            <button
                              type="button"
                              onClick={() => toggleSelectOrderKey(key)}
                              aria-label={`Select order ${order.orderRef}`}
                              aria-pressed={isSelected}
                              className={`btn-tactile mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border shrink-0 ${
                                isSelected
                                  ? 'border-[#00E676] bg-[#00E676] text-black nix-check-pop'
                                  : 'border-[#3f3f46] bg-black text-transparent hover:border-[#00E676]/60'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </button>
                          )}

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center rounded-md border border-[#00E676]/35 bg-[#00E676]/12 px-2 py-0.5 font-mono text-xs font-bold text-[#00E676]">
                                {order.orderRef}
                              </span>
                              <span className="font-mono text-[11px] font-medium text-[#d4d4d8]">
                                {order.orderId}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCardOrderId(order, key)}
                                className="btn-tactile inline-flex items-center gap-1 rounded-md border border-[#27272a] bg-black px-1.5 py-0.5 text-[10px] font-medium text-[#a1a1aa] hover:border-[#00E676]/50 hover:text-[#00E676]"
                              >
                                {isCopiedId ? (
                                  <>
                                    <Check className="h-2.5 w-2.5 text-[#00E676]" />
                                    <span className="text-[#00E676]">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-2.5 w-2.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <p className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] text-[#71717a]">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{formatTrackerTimestamp(order.date)}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold whitespace-nowrap ${statusMeta.pillClasses}`}
                          >
                            {statusMeta.label}
                          </span>
                          {editOrdersMode && onDeleteOrder && (
                            <button
                              type="button"
                              onClick={() => onDeleteOrder(key)}
                              aria-label={`Delete order ${order.orderRef}`}
                              className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/35 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Itemized Services / Packs + Total Estimate */}
                      <div className="rounded-xl border border-[#18181b] bg-black/60 divide-y divide-[#18181b]">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${key}-it-${idx}`}
                            className="px-3 py-2 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-white truncate">
                                  {item.title}
                                </p>
                                <p className="font-mono text-[10px] text-[#71717a]">
                                  {item.category} · ×{item.quantity}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#00E676] shrink-0">
                                {item.amountLabel === '₹0 / FREE DROP'
                                  ? 'FREE DROP (₹0)'
                                  : item.amountLabel}
                              </span>
                            </div>
                            {item.lineNote && (
                              <p className="text-[11px] text-[#a1a1aa] pl-2 border-l border-[#00E676]/40">
                                {item.lineNote}
                              </p>
                            )}
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 bg-[#040605] px-3 py-2 text-xs">
                          <span className="text-[11px] font-medium text-[#a1a1aa]">
                            Total Estimate ({order.yourBudget})
                          </span>
                          <span className="font-mono tabular-nums text-sm font-bold text-white">
                            {order.estimatedTotal}
                          </span>
                        </div>
                      </div>

                      {order.ownerNote && (
                        <div className="rounded-xl border border-[#00E676]/40 bg-[#00E676]/[0.07] px-3 py-2.5 text-xs">
                          <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#00E676]">
                            Owner / Production Desk Update
                          </p>
                          <p className="mt-1 text-[#e4e4e7] leading-relaxed whitespace-pre-wrap">
                            {order.ownerNote}
                          </p>
                        </div>
                      )}

                      {/* Direct Support Contact Strip */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <a
                          href={effectiveDirectDiscordUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-tactile inline-flex h-8.5 items-center justify-center gap-1 rounded-lg bg-[#00E676] px-2 text-[10.5px] font-bold text-black hover:bg-[#19ff96]"
                        >
                          <DiscordIcon className="h-3 w-3 shrink-0 text-black" />
                          <span className="truncate">Chat on Discord</span>
                        </a>
                        <a
                          href={effectiveDiscordInvite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-tactile inline-flex h-8.5 items-center justify-center gap-1 rounded-lg border border-[#27272a] bg-black px-2 text-[10.5px] font-semibold text-white hover:border-[#5865F2]/60"
                        >
                          <DiscordIcon className="h-3 w-3 shrink-0 text-[#5865F2]" />
                          <span className="truncate">Join Discord</span>
                        </a>
                        <a
                          href={`mailto:${effectiveEmailAddress}`}
                          className="btn-tactile inline-flex h-8.5 items-center justify-center gap-1 rounded-lg border border-[#27272a] bg-black px-2 text-[10.5px] font-semibold text-white hover:border-[#00E676]/50 hover:text-[#00E676]"
                        >
                          <Mail className="h-3 w-3 shrink-0 text-[#00E676]" />
                          <span className="truncate">Email Desk</span>
                        </a>
                      </div>

                      {/* A-to-Z Courier-Style Tracking Timeline */}
                      <CourierOrderTracker
                        order={order}
                        windowHours={order.timerHours ?? copyOverrides?.orderTimerHours}
                        timerMode={copyOverrides?.orderTimerMode}
                        reviewTitle={copyOverrides?.orderReviewTitle}
                        reviewSubtitle={copyOverrides?.orderReviewSubtitle}
                        discordUrl={effectiveDirectDiscordUrl}
                        emailAddress={effectiveEmailAddress}
                        onDownloadReceipt={() => handleDownloadCardReceipt(order, key)}
                      />

                      {/* Quick Download Receipt Footer */}
                      <button
                        type="button"
                        onClick={() => handleDownloadCardReceipt(order, key)}
                        disabled={isDownloading}
                        className="btn-tactile inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/45 bg-[#00E676]/10 px-3 text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-65"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Generating Receipt...</span>
                          </>
                        ) : isDownloaded ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Official PNG Downloaded</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Download Official PNG Receipt</span>
                          </>
                        )}
                      </button>
                    </article>
                  );
                })}

                {editOrdersMode && onClearOrders && orders.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearOrders();
                      setEditOrdersMode(false);
                      setSelectedOrderKeys([]);
                    }}
                    className="btn-tactile inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear All Orders ({orders.length})</span>
                  </button>
                )}
              </div>
            )
          ) : confirmation ? (
            celebrationPhase === 'splash' ? (
              <div className="h-full min-h-[280px]" aria-hidden="true" />
            ) : (
            <div
              key={`order-pass-${confirmation.orderRef}`}
              className="nix-order-pass-in flex flex-col items-center py-4 text-center"
            >
              {/* Executive Nix Network Order Pass */}
              <div className="relative w-full overflow-hidden rounded-2xl border border-[#00ff88]/35 bg-[#080B0A] p-5">
                <div
                  className="pointer-events-none absolute inset-x-10 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#00ff88] to-transparent"
                  aria-hidden="true"
                />

                {/* Header: Animated Emerald Checkmark + Headline */}
                <div className="relative flex flex-col items-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#00ff88]/40 bg-[#00ff88]/10">
                    <svg
                      className="h-7 w-7 text-[#00ff88]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path className="check-draw" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>

                  <p className="mt-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#00ff88]">
                    Nix Network Order Pass
                  </p>
                  <h3 className="mt-1.5 text-xl font-bold tracking-tight text-white">
                    {copyOverrides?.orderConfirmedTitle || 'Order Confirmed & Dispatched'}
                  </h3>
                  <p className="mt-1.5 max-w-[300px] text-xs leading-relaxed text-[#a1a1aa]">
                    {copyOverrides?.orderConfirmedMessage ||
                      'Our production desk has received your brief and will reach out shortly.'}
                  </p>
                </div>

                {/* Order Ticket Card */}
                <div className="relative mt-5 rounded-xl border border-[#18181b] bg-[#060606]/90 p-3.5 text-left divide-y divide-[#141418]">
                  <div className="flex items-center justify-between gap-3 pb-2.5 text-xs">
                    <span className="text-[#71717a]">Order Reference</span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-sm font-bold text-[#00ff88]">
                        {confirmation.orderRef}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyOrderRef}
                        className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#18181b] bg-[#0a0a0a] text-[#a1a1aa] hover:border-[#00ff88]/50 hover:text-[#00ff88]"
                        aria-label="Copy Order Reference"
                        title={copiedRef ? 'Copied!' : 'Copy Order Reference'}
                      >
                        {copiedRef ? (
                          <Check className="h-3 w-3 text-[#00ff88]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="text-[#71717a]">Order ID</span>
                    <span className="font-mono font-medium text-[#e4e4e7]">
                      {confirmation.orderId}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="text-[#71717a]">Client</span>
                    <span className="font-semibold text-white truncate max-w-[205px]">
                      {confirmation.clientName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="text-[#71717a]">Discord Handle</span>
                    <span className="font-mono text-[#00ff88] truncate max-w-[205px]">
                      {confirmation.discordTag}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="text-[#71717a]">Contact</span>
                    <span className="font-mono text-[#e4e4e7] truncate max-w-[215px]">
                      {confirmation.contact}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="text-[#71717a]">Estimated Total</span>
                    <span className="font-mono tabular-nums font-bold text-white">
                      {confirmation.totalLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-2.5 text-xs">
                    <span className="text-[#71717a]">Your Budget</span>
                    <span className="font-mono font-semibold text-[#00ff88]">
                      {confirmation.budgetLabel}
                    </span>
                  </div>
                </div>

                {/* Clean Multi-Channel Telemetry Strip */}
                <div className="relative mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-[#00ff88]/25 bg-[#00ff88]/[0.04] p-1.5">
                  <div className="flex flex-col items-center justify-center rounded-lg bg-black/50 px-1.5 py-2 text-center">
                    <span className="font-mono text-[9.5px] font-bold text-[#00ff88] whitespace-nowrap">
                      ✓ Discord
                    </span>
                    <span className="mt-0.5 text-[9px] font-medium text-[#a1a1aa]">
                      Delivered
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-lg bg-black/50 px-1.5 py-2 text-center border-x border-[#00ff88]/15">
                    <span className="font-mono text-[9.5px] font-bold text-[#00ff88] whitespace-nowrap">
                      ✓ Telegram
                    </span>
                    <span className="mt-0.5 text-[9px] font-medium text-[#a1a1aa]">
                      Synced
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-lg bg-black/50 px-1.5 py-2 text-center">
                    <span className="font-mono text-[9.5px] font-bold text-[#00ff88] whitespace-nowrap">
                      ✓ Email
                    </span>
                    <span className="mt-0.5 text-[9px] font-medium text-[#a1a1aa]">
                      Dispatched
                    </span>
                  </div>
                </div>
              </div>

              {/* Official PNG Receipt Preview */}
              {confirmation.receiptPreviewUrl && (
                <div className="mt-4 w-full overflow-hidden rounded-2xl border border-[#18181b] bg-[#050505] p-2">
                  <img
                    src={confirmation.receiptPreviewUrl}
                    alt={`Nix Network official receipt ${confirmation.orderRef}`}
                    className="h-auto w-full rounded-xl object-contain"
                  />
                </div>
              )}

              {/* Action Button Stack */}
              <div className="mt-5 flex w-full flex-col gap-2.5">
                {/* 1. Primary Emerald CTA: Chat Directly on Discord */}
                <a
                  href={effectiveDirectDiscordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00ff88] px-4 text-sm font-bold text-black hover:bg-[#19ff96]"
                >
                  <DiscordIcon className="h-4 w-4 shrink-0 text-black" />
                  <span>Chat Directly on Discord</span>
                </a>

                {/* 2. Two-Column Social Row: Join Discord & YouTube */}
                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={effectiveDiscordInvite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-tactile inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080B0A] px-3 text-xs sm:text-sm font-semibold text-white hover:border-[#5865F2]/60"
                  >
                    <DiscordIcon className="h-4 w-4 shrink-0 text-[#5865F2]" />
                    <span>Join Discord</span>
                  </a>
                  <a
                    href={effectiveYoutubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-tactile inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080B0A] px-3 text-xs sm:text-sm font-semibold text-white hover:border-[#FF0000]/60"
                  >
                    <YouTubeIcon className="h-4 w-4 shrink-0 text-[#FF0000]" />
                    <span>YouTube</span>
                  </a>
                </div>

                {/* 3. Full-Width Utility Button: Copy Order Summary */}
                <button
                  type="button"
                  onClick={handleCopyOrderSummary}
                  className="btn-tactile inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080B0A] px-4 text-sm font-semibold text-white hover:border-[#00ff88]/50 hover:text-[#00ff88]"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="h-4 w-4 text-[#00ff88]" />
                      <span className="text-[#00ff88]">Copied ✓</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-[#a1a1aa]" />
                      <span>Copy Order Summary</span>
                    </>
                  )}
                </button>

                {/* 4. Full-Width Outlined Emerald Button: Download Official PNG Receipt */}
                <button
                  type="button"
                  onClick={handleDownloadReceipt}
                  disabled={downloadingReceipt}
                  className="btn-tactile inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#00ff88] bg-[#00ff88]/10 px-4 text-sm font-bold text-[#00ff88] hover:bg-[#00ff88] hover:text-black disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {downloadingReceipt ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating Receipt...
                    </>
                  ) : receiptDownloaded ? (
                    <>
                      <Check className="h-4 w-4" />
                      Official Receipt Downloaded
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      Download Official PNG Receipt
                    </>
                  )}
                </button>
              </div>

              {/* Live Order Review & Delivery Window Timer Card */}
              <div className="mt-4 w-full">
                <OrderReviewTimerCard
                  createdAtIso={confirmation.timestampIso}
                  windowHours={copyOverrides?.orderTimerHours}
                  mode={copyOverrides?.orderTimerMode}
                  reviewTitle={copyOverrides?.orderReviewTitle}
                  reviewSubtitle={copyOverrides?.orderReviewSubtitle}
                  variant="full"
                />
              </div>

              {/* Quick Track in Your Orders + Bottom Navigation Link */}
              <button
                type="button"
                onClick={() => {
                  resetConfirmation();
                  setDrawerTab('orders');
                }}
                className="btn-tactile mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#080B0A] px-4 text-xs font-semibold text-white hover:border-[#00E676]/50 hover:text-[#00E676]"
              >
                <span>Track Application Live in Your Orders</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  resetConfirmation();
                  handleClose();
                }}
                className="mt-2 py-2 text-xs font-medium text-[#71717a] transition-colors hover:text-white"
              >
                Continue Browsing Catalog
              </button>
            </div>
            )
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#18181b] bg-[#080808] text-[#71717a]">
                <ShoppingCart className="h-6 w-6" />
              </div>
              <p className="mt-4 text-base font-bold text-white">
                Your cart is empty
              </p>
              <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-[#a1a1aa]">
                Add services, digital asset packs, or free tool requests to send one
                unified project brief.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="btn-tactile mt-6 rounded-xl border border-[#00ff88]/40 bg-[#00ff88]/10 px-5 py-2.5 text-xs font-semibold text-[#00ff88] hover:bg-[#00ff88] hover:text-black"
              >
                Explore Catalog
              </button>
            </div>
          ) : (
            <form
              id="nix-checkout-form"
              onSubmit={handleSubmit}
              className="space-y-6"
              noValidate
            >
              {/* STEP 01 — SELECTED ITEMS */}
              <section aria-labelledby="step-items-title">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-[#00ff88] tracking-[0.14em]">
                      01
                    </span>
                    <h3
                      id="step-items-title"
                      className="text-xs font-semibold uppercase tracking-[0.12em] text-[#d4d4d8]"
                    >
                      Selected Items
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-[#71717a]">
                    {itemCount} {itemCount === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {entries.map(({ item, quantity }) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[#18181b] bg-[#080808] p-3.5 transition-colors hover:border-[#27272a]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="inline-flex items-center rounded-full border border-[#27272a] bg-black px-2 py-0.5 font-mono text-[10px] text-[#a1a1aa]">
                            {item.category}
                          </span>
                          <p className="mt-1.5 text-sm font-bold text-white leading-snug">
                            {item.title}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#71717a] transition-colors hover:bg-red-500/10 hover:text-red-400 shrink-0"
                          aria-label={`Remove ${item.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="inline-flex items-center rounded-lg border border-[#18181b] bg-black p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, -1)}
                            className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-[#18181b] hover:text-white"
                            aria-label={`Decrease quantity for ${item.title}`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-8 text-center font-mono tabular-nums text-xs font-semibold text-white">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, 1)}
                            className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-[#18181b] hover:text-white"
                            aria-label={`Increase quantity for ${item.title}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <span className="font-mono tabular-nums text-sm font-bold text-[#00ff88]">
                          {item.isRequestOnly
                            ? 'Request'
                            : item.isFreeDrop
                            ? 'FREE DROP (₹0)'
                            : item.isFree
                            ? 'FREE'
                            : formatInr(item.price * quantity)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              {/* STEP 02 — ESTIMATE & "YOUR BUDGET" SELECTOR */}
              <section aria-labelledby="step-budget-title">
                <div className="mb-3 flex items-center gap-2">
                  <span className="font-mono text-[10px] font-semibold text-[#00ff88] tracking-[0.14em]">
                    02
                  </span>
                  <h3
                    id="step-budget-title"
                    className="text-xs font-semibold uppercase tracking-[0.12em] text-[#d4d4d8]"
                  >
                    Estimate &amp; Budget
                  </h3>
                </div>

                <div className="rounded-2xl border border-[#18181b] bg-[#070707] p-4 space-y-4">
                  {/* Top row: Base Estimate */}
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Base Estimate
                      </p>
                      <p className="text-[11px] text-[#71717a]">
                        Auto-calculated from selected items
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-2xl font-bold text-white leading-none">
                        {formatInr(subtotal)}
                      </p>
                      {hasFreeOrRequest && (
                        <p className="mt-1 font-mono text-[10px] text-[#00ff88]">
                          + free / request
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Divider + Your Budget selector */}
                  <div className="border-t border-[#18181b] pt-4">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <label
                        htmlFor="custom-budget-input"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-white"
                      >
                        <Wallet className="h-3.5 w-3.5 text-[#00ff88]" />
                        Your Budget (INR)
                      </label>
                      <span className="font-mono text-[10px] text-[#00ff88] truncate max-w-[160px]">
                        {resolvedBudgetLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {BUDGET_PRESETS.map((preset) => {
                        const active =
                          !customBudget.trim() && selectedBudgetPreset === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setSelectedBudgetPreset(preset);
                              setCustomBudget('');
                            }}
                            className={`btn-tactile rounded-full border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                              active
                                ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                                : 'border-[#18181b] bg-black text-[#a1a1aa] hover:border-[#27272a] hover:text-white'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative mt-3">
                      <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
                      <input
                        id="custom-budget-input"
                        type="text"
                        inputMode="numeric"
                        value={customBudget}
                        onChange={(e) => setCustomBudget(e.target.value)}
                        placeholder="Optional custom budget (e.g., 2,500)"
                        className="h-10 w-full rounded-xl border border-[#18181b] bg-black pl-9 pr-3 font-mono text-xs text-white placeholder-[#52525b] transition-all focus:border-[#00ff88]/70 focus:outline-none focus:ring-2 focus:ring-[#00ff88]/20"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* STEP 03 — CLIENT DETAILS */}
              <section aria-labelledby="step-client-title" className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-semibold text-[#00ff88] tracking-[0.14em]">
                    03
                  </span>
                  <h3
                    id="step-client-title"
                    className="text-xs font-semibold uppercase tracking-[0.12em] text-[#d4d4d8]"
                  >
                    Client Details
                  </h3>
                </div>

                <div>
                  <label
                    htmlFor="client-name"
                    className="block text-xs font-medium text-[#d4d4d8]"
                  >
                    Full Name / Creator Name <span className="text-[#00ff88]">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525b]" />
                    <input
                      id="client-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Nix Network"
                      className="h-11 w-full rounded-xl border border-[#18181b] bg-[#080808] pl-10 pr-3.5 text-sm text-white placeholder-[#52525b] transition-all focus:border-[#00ff88]/70 focus:outline-none focus:ring-2 focus:ring-[#00ff88]/20"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="discord-user"
                    className="block text-xs font-medium text-[#d4d4d8]"
                  >
                    Discord Username <span className="text-[#00ff88]">*</span>
                  </label>
                  <div className="relative mt-1.5 flex h-11 w-full items-center overflow-hidden rounded-xl border border-[#18181b] bg-[#080808] transition-all focus-within:border-[#00ff88]/70 focus-within:ring-2 focus-within:ring-[#00ff88]/20">
                    <div className="flex h-full items-center gap-2 border-r border-[#18181b] bg-black/70 px-3 text-[#71717a] shrink-0">
                      <DiscordIcon className="h-4 w-4 text-[#5865F2]" />
                      <span className="font-mono text-sm font-semibold text-[#00ff88] select-none">
                        @
                      </span>
                    </div>
                    <input
                      id="discord-user"
                      type="text"
                      required
                      value={discordUser}
                      onChange={(e) =>
                        setDiscordUser(e.target.value.replace(/^@+/, ''))
                      }
                      placeholder="username"
                      className="h-full w-full bg-transparent px-3 font-mono text-sm text-white placeholder-[#52525b] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={
                        contactMode === 'whatsapp'
                          ? 'contact-whatsapp'
                          : 'contact-email'
                      }
                      className="block text-xs font-medium text-[#d4d4d8]"
                    >
                      Preferred Contact <span className="text-[#00ff88]">*</span>
                    </label>

                    <div
                      role="tablist"
                      aria-label="Preferred contact method"
                      className="inline-flex items-center rounded-full border border-[#18181b] bg-[#0a0a0a] p-0.5"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={contactMode === 'whatsapp'}
                        onClick={() => {
                          setContactMode('whatsapp');
                          setErrorMsg(null);
                        }}
                        className={`btn-tactile inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                          contactMode === 'whatsapp'
                            ? 'bg-[#00ff88]/15 text-[#00ff88] shadow-[inset_0_0_0_1px_rgba(0,255,136,0.4)]'
                            : 'text-[#71717a] hover:text-white'
                        }`}
                      >
                        <WhatsAppIcon className="h-3 w-3" />
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={contactMode === 'email'}
                        onClick={() => {
                          setContactMode('email');
                          setErrorMsg(null);
                        }}
                        className={`btn-tactile inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                          contactMode === 'email'
                            ? 'bg-[#00ff88]/15 text-[#00ff88] shadow-[inset_0_0_0_1px_rgba(0,255,136,0.4)]'
                            : 'text-[#71717a] hover:text-white'
                        }`}
                      >
                        <Mail className="h-3 w-3" />
                        <span>Email</span>
                      </button>
                    </div>
                  </div>

                  {contactMode === 'whatsapp' ? (
                    <div className="relative mt-1.5 flex h-11 w-full items-center overflow-hidden rounded-xl border border-[#18181b] bg-[#080808] transition-all focus-within:border-[#00ff88]/70 focus-within:ring-2 focus-within:ring-[#00ff88]/20">
                      <div className="relative flex h-full items-center gap-1.5 border-r border-[#18181b] bg-[#0a0a0a] pl-3 pr-2 shrink-0">
                        <WhatsAppIcon className="h-4 w-4 text-[#00ff88] shrink-0" />
                        <select
                          aria-label="Country calling code"
                          value={countryIso}
                          onChange={(e) => {
                            const nextIso = e.target.value;
                            setCountryIso(nextIso);
                            setErrorMsg(null);
                            const nextCountry = COUNTRY_CODES.find(
                              (c) => c.iso === nextIso
                            );
                            if (nextCountry && whatsappNumber) {
                              setWhatsappNumber(
                                whatsappNumber
                                  .replace(/\D/g, '')
                                  .slice(0, nextCountry.maxDigits)
                              );
                            }
                          }}
                          className="appearance-none bg-transparent pr-4 font-mono text-xs font-semibold text-white focus:outline-none cursor-pointer"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option
                              key={c.iso}
                              value={c.iso}
                              className="bg-[#0a0a0a] text-white"
                            >
                              {c.flag} {c.dial} ({c.iso})
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
                      </div>
                      <input
                        id="contact-whatsapp"
                        type="tel"
                        inputMode="numeric"
                        maxLength={selectedCountry.maxDigits}
                        required
                        value={whatsappNumber}
                        onChange={(e) => {
                          setWhatsappNumber(
                            sanitizePhoneInput(e.target.value, selectedCountry)
                          );
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder={selectedCountry.placeholder}
                        className="h-full w-full min-w-0 bg-transparent px-3 font-mono text-sm text-white placeholder-[#52525b] focus:outline-none"
                      />
                      <span
                        className={`pr-3 font-mono tabular-nums text-[10px] shrink-0 select-none ${
                          whatsappNumber.length >= selectedCountry.minDigits &&
                          whatsappNumber.length <= selectedCountry.maxDigits
                            ? 'text-[#00ff88]'
                            : 'text-[#52525b]'
                        }`}
                        aria-hidden="true"
                      >
                        {whatsappNumber.length}/{selectedCountry.maxDigits}
                      </span>
                    </div>
                  ) : (
                    <div className="relative mt-1.5 flex h-11 w-full items-center overflow-hidden rounded-xl border border-[#18181b] bg-[#080808] transition-all focus-within:border-[#00ff88]/70 focus-within:ring-2 focus-within:ring-[#00ff88]/20">
                      <div className="flex h-full items-center gap-2 border-r border-[#18181b] bg-[#0a0a0a] px-3 text-[#71717a] shrink-0">
                        <Mail className="h-4 w-4 text-[#00ff88]" />
                        <span className="font-mono text-sm font-semibold text-[#00ff88] select-none">
                          @
                        </span>
                      </div>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="client@gmail.com"
                        className="h-full w-full bg-transparent px-3 font-mono text-sm text-white placeholder-[#52525b] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="project-notes"
                    className="block text-xs font-medium text-[#d4d4d8]"
                  >
                    Project Details / Custom Notes
                  </label>
                  <div className="relative mt-1.5">
                    <FileText className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#52525b]" />
                    <textarea
                      id="project-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Need 3 gaming thumbnails + 1 Minecraft Discord server..."
                      className="w-full resize-none rounded-xl border border-[#18181b] bg-[#080808] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-[#52525b] transition-all focus:border-[#00ff88]/70 focus:outline-none focus:ring-2 focus:ring-[#00ff88]/20"
                    />
                  </div>
                </div>

                {blockedNotice && (
                  <div
                    role="alert"
                    className="nix-accordion-in rounded-xl border border-red-500/60 bg-red-600/15 px-3.5 py-3 text-xs text-red-200 space-y-1"
                  >
                    <p className="flex items-start gap-2 font-bold text-red-300 leading-snug">
                      <Ban className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                      <span>{blockedNotice.message}</span>
                    </p>
                    {blockedNotice.reason && (
                      <p className="pl-6 text-[11px] text-red-200/90">
                        Reason: {blockedNotice.reason}
                      </p>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
                  >
                    {errorMsg}
                  </p>
                )}
              </section>
            </form>
          )}
        </div>

        {/* Sticky Bottom Checkout Bar */}
        {drawerTab === 'cart' && !confirmation && entries.length > 0 && (
          <div className="sticky bottom-0 border-t border-[#18181b] bg-[#080B0A] px-5 py-4">
            <button
              type="submit"
              form="nix-checkout-form"
              onClick={() => unlockOrderSuccessAudio()}
              disabled={submitting || cooldownSec > 0}
              className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00ff88] px-5 text-sm font-bold text-black hover:bg-[#19ff96] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending Order...
                </>
              ) : cooldownSec > 0 ? (
                `Please wait ${cooldownSec}s...`
              ) : (
                copyOverrides?.checkoutButtonLabel || 'Confirm & Send Order'
              )}
            </button>
            <p className="mt-2.5 text-center text-[11px] text-[#71717a]">
              {copyOverrides?.deliveryInstructions ||
                'Instant dispatch to Nix Network Discord, Telegram & Email'}
            </p>
          </div>
        )}
      </aside>

      {/* STAGE 1 — Full-Screen Blinkit-style Order Confirmation Celebration Splash (~2.9s) */}
      {confirmation && celebrationPhase !== 'idle' && (
        <div
          role="status"
          aria-live="assertive"
          aria-label="Your order has been placed"
          onClick={(e) => e.stopPropagation()}
          className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#080B0A] px-6 text-center select-none ${
            celebrationPhase === 'exiting' ? 'nix-splash-out pointer-events-none' : 'nix-splash-backdrop-in'
          }`}
        >
          {/* Soft calm breathing emerald aura behind checkmark emblem */}
          <div
            aria-hidden="true"
            className="nix-splash-breathe pointer-events-none absolute left-1/2 top-[44%] h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(0, 230, 118, 0.22) 0%, rgba(0, 230, 118, 0.06) 44%, transparent 72%)',
            }}
          />

          <div className="relative flex flex-col items-center">
            {/* Animated Checkmark Emblem + Concentric Radial Pulse Waves + GPU Sparkles */}
            <div className="relative flex h-28 w-28 items-center justify-center">
              <span
                aria-hidden="true"
                className="nix-splash-pulse-1 pointer-events-none absolute inset-2 rounded-full border-2 border-[#00E676]/55"
              />
              <span
                aria-hidden="true"
                className="nix-splash-pulse-2 pointer-events-none absolute inset-2 rounded-full border border-[#00E676]/40"
              />

              {CELEBRATION_SPARKLES.map((dot, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={
                    {
                      '--sx': dot.sx,
                      '--sy': dot.sy,
                      '--sdelay': dot.delay,
                      backgroundColor: dot.color,
                    } as CSSProperties
                  }
                  className={`nix-splash-sparkle pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${dot.size}`}
                />
              ))}

              <div className="nix-splash-badge relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#00E676] bg-[#00E676]/15">
                <svg
                  className="h-12 w-12 text-[#00E676]"
                  viewBox="0 0 36 36"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="18"
                    cy="18"
                    r="16"
                    stroke="#00E676"
                    strokeOpacity="0.25"
                    strokeWidth="1.5"
                  />
                  <path
                    className="nix-splash-check"
                    d="M10.5 18.5L15.6 23.6L25.8 12.6"
                    stroke="#00E676"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Typography Reveal */}
            <h3 className="nix-splash-text-1 mt-7 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Your order has been placed
            </h3>
            <p className="nix-splash-text-2 mt-2.5 max-w-sm text-sm font-medium text-[#00E676]/85">
              Assigning your Nix Network production desk...
            </p>
            <div className="nix-splash-text-2 mt-5 inline-flex items-center gap-2 rounded-full border border-[#00E676]/30 bg-[#0E1311] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#00E676]">
              <span>{confirmation.orderRef}</span>
              <span className="text-[#52525b]">•</span>
              <span className="text-[#d4d4d8]">{confirmation.orderId}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
