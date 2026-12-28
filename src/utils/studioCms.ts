import {
  BGM_MOODS,
  COMMUNITY_DROPS,
  CONTACT_EMAIL,
  OFFICIAL_DISCORD_INVITE,
  SERVICES,
  STORE_ASSETS,
  TOOL_HUB_ITEMS,
  YOUTUBE_CHANNEL_URL,
  formatInr,
  type BgmMoodPreset,
  type CatalogItem,
} from '../data/catalog';
import { loadOwnerPin, saveOwnerPin } from './ownerOtp';

export const CMS_STORAGE_KEY = 'nix_network_studio_cms_v1';
export const DEFAULT_OWNER_PIN = '1215';
export const DEFAULT_FIREBASE_DB_URL = 'https://nix-network-b7fac-default-rtdb.firebaseio.com';
export const DEFAULT_SYSTEM_LOGS_WEBHOOK_URL = '';
export const DEFAULT_TELEGRAM_BOT_TOKEN = '9019188976:AAHOKvluthDsHOdqV_vRz7qBDWijEnMe7VY';
export const DEFAULT_TELEGRAM_CHAT_ID = '9059839295';
export const SPECTRUM_THEME_VALUE = 'spectrum';
export const SPECTRUM_GRADIENT = 'linear-gradient(135deg, #00ff88, #00e5ff, #a855f7)';
export const RGB_CHROMA_THEME_VALUE = 'rgb-chroma';
export const RGB_CHROMA_GRADIENT =
  'linear-gradient(135deg, #ff3b5c 0%, #ffb700 20%, #00ff88 40%, #00e5ff 60%, #7c3aed 80%, #ec4899 100%)';

export type RgbCycleSpeed = 'chill' | 'normal' | 'hyper';

export const RGB_CYCLE_SPEED_DEG_PER_SEC: Record<RgbCycleSpeed, number> = {
  chill: 18,
  normal: 44,
  hyper: 112,
};

export function normalizeRgbCycleSpeed(value: unknown): RgbCycleSpeed {
  if (value === 'chill' || value === 'normal' || value === 'hyper') return value;
  return 'normal';
}

export function sanitizeFirebaseDbUrl(raw?: string): string {
  if (typeof raw !== 'string') return DEFAULT_FIREBASE_DB_URL;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_FIREBASE_DB_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_FIREBASE_DB_URL;
    }
    return `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return DEFAULT_FIREBASE_DB_URL;
  }
}

export function sanitizeWebhookUrl(raw?: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getActiveFirebaseDbUrl(): string {
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return DEFAULT_FIREBASE_DB_URL;
    const parsed = JSON.parse(raw) as Partial<StudioCmsConfig>;
    return sanitizeFirebaseDbUrl(parsed.firebaseDbUrl);
  } catch {
    return DEFAULT_FIREBASE_DB_URL;
  }
}

export function getActiveSystemLogsWebhookUrl(): string {
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Partial<StudioCmsConfig>;
    return sanitizeWebhookUrl(parsed.systemLogsWebhookUrl);
  } catch {
    return '';
  }
}

export function getActiveTelegramConfig(): { botToken: string; chatId: string } {
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return { botToken: DEFAULT_TELEGRAM_BOT_TOKEN, chatId: DEFAULT_TELEGRAM_CHAT_ID };
    const parsed = JSON.parse(raw) as Partial<StudioCmsConfig>;
    const botToken =
      typeof parsed.telegramBotToken === 'string'
        ? parsed.telegramBotToken.trim()
        : DEFAULT_TELEGRAM_BOT_TOKEN;
    const chatId =
      typeof parsed.telegramChatId === 'string'
        ? parsed.telegramChatId.trim()
        : DEFAULT_TELEGRAM_CHAT_ID;
    return { botToken, chatId };
  } catch {
    return { botToken: DEFAULT_TELEGRAM_BOT_TOKEN, chatId: DEFAULT_TELEGRAM_CHAT_ID };
  }
}

export interface ThemePreset {
  id: string;
  name: string;
  hex: string;
  note: string;
  gradient?: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'emerald', name: 'Nix Emerald', hex: '#00e676', note: 'Executive studio default' },
  { id: 'matrix', name: 'Emerald Matrix', hex: '#00ff88', note: 'Hyper OLED neon' },
  { id: 'cyan', name: 'Electric Cyan', hex: '#00e5ff', note: 'High-tech studio glow' },
  { id: 'purple', name: 'Neon Cyber Purple', hex: '#a855f7', note: 'Future synth aesthetic' },
  { id: 'pink', name: 'Hyper Pink / Magenta', hex: '#ec4899', note: 'Viral creator pop' },
  { id: 'crimson', name: 'Crimson Pulse', hex: '#ff3b5c', note: 'Esports intensity' },
  { id: 'orange', name: 'Sunset Solar Orange', hex: '#ff7a00', note: 'Warm kinetic energy' },
  { id: 'gold', name: 'Royal Amber Gold', hex: '#f59e0b', note: 'Luxury agency warmth' },
  { id: 'blue', name: 'Cobalt Electric Blue', hex: '#3b82f6', note: 'Clean executive edge' },
  { id: 'lime', name: 'Lime Volt', hex: '#a3e635', note: 'Sharp acid highlight' },
  {
    id: 'spectrum',
    name: 'Vibrant Spectrum Mode',
    hex: SPECTRUM_THEME_VALUE,
    note: 'Multi-color neon gradient',
    gradient: SPECTRUM_GRADIENT,
  },
  {
    id: 'rgb-chroma',
    name: 'RGB Chroma Cycle',
    hex: RGB_CHROMA_THEME_VALUE,
    note: 'Live dynamic spectrum wave',
    gradient: RGB_CHROMA_GRADIENT,
  },
];

export type SurfaceTone = 'obsidian' | 'emerald-night' | 'graphite';
export type BorderContrast = 'subtle' | 'crisp' | 'bold';
export type BadgeStyle = 'emerald' | 'tinted' | 'neutral';
export type FontStyle = 'sans' | 'display';
export type CardRadius = 'sharp' | 'rounded' | 'pill';
export type GridDensity = 'compact' | 'balanced' | 'spacious';

export interface StudioThemeSettings {
  surfaceTone: SurfaceTone;
  borderContrast: BorderContrast;
  badgeStyle: BadgeStyle;
  fontStyle: FontStyle;
  cardRadius: CardRadius;
  gridDensity: GridDensity;
  rgbCycleSpeed?: RgbCycleSpeed;
}

export const DEFAULT_THEME_SETTINGS: StudioThemeSettings = {
  surfaceTone: 'obsidian',
  borderContrast: 'crisp',
  badgeStyle: 'emerald',
  fontStyle: 'sans',
  cardRadius: 'rounded',
  gridDensity: 'balanced',
  rgbCycleSpeed: 'normal',
};

export interface StudioFilterPillConfig {
  id: string;
  label: string;
  value: string;
  icon: string;
  hidden?: boolean;
  isCustom?: boolean;
}

export interface StudioSectionConfig {
  id: string;
  label: string;
  icon: string;
  notice?: string;
  hidden?: boolean;
  isCustom?: boolean;
  filters: StudioFilterPillConfig[];
}

export function createDefaultSections(): StudioSectionConfig[] {
  return [
    {
      id: 'services',
      label: 'Services',
      icon: 'zap',
      notice: '',
      hidden: false,
      filters: [
        { id: 'f-srv-starters', label: '₹99 Starters', value: '₹99 Starter Packs', icon: 'zap' },
        { id: 'f-srv-discord', label: 'Discord Setup', value: 'Discord Setup', icon: 'server' },
        { id: 'f-srv-video', label: 'Video Editing', value: 'Video Editing', icon: 'video' },
        { id: 'f-srv-gfx', label: 'Thumbnails & GFX', value: 'Thumbnails & GFX', icon: 'palette' },
        { id: 'f-srv-web', label: 'Websites', value: 'Websites', icon: 'globe' },
        { id: 'f-srv-script', label: 'Script Writing', value: 'Script Writing', icon: 'file-text' },
        { id: 'f-srv-yt', label: 'YT & Insta Setup', value: 'YT & Insta Setup', icon: 'trending-up' },
        { id: 'f-srv-music', label: 'AI Music', value: 'Custom AI Music', icon: 'music' },
      ],
    },
    {
      id: 'store',
      label: 'Digital Store',
      icon: 'shopping-bag',
      notice: '',
      hidden: false,
      filters: [
        { id: 'f-str-sfx', label: 'SFX & BGM Packs', value: 'SFX & BGM Packs', icon: 'waveform' },
        { id: 'f-str-gfx', label: 'Premium GFX', value: 'Premium GFX', icon: 'sparkles' },
        { id: 'f-str-bg', label: '4K Backgrounds', value: '4K Backgrounds', icon: 'image' },
        { id: 'f-str-luts', label: 'Fonts & LUTs', value: 'Fonts & LUTs', icon: 'type' },
      ],
    },
    {
      id: 'tools',
      label: 'Apps & Mods',
      icon: 'smartphone',
      notice: 'Safe creator preset kits & configs delivered after Discord or email request',
      hidden: false,
      filters: [],
    },
  ];
}

export interface PresetArtworkOption {
  id: string;
  label: string;
  dataUrl: string;
}

function makePresetSvg(bg1: string, bg2: string, accent: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient><radialGradient id="r" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.32"/><stop offset="100%" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="url(#g)"/><rect width="800" height="450" fill="url(#r)"/><g stroke="${accent}" stroke-opacity="0.14" stroke-width="1"><path d="M0 90H800M0 180H800M0 270H800M0 360H800"/><path d="M160 0V450M320 0V450M480 0V450M640 0V450"/></g><text x="400" y="232" text-anchor="middle" fill="#ffffff" fill-opacity="0.9" font-family="Plus Jakarta Sans,sans-serif" font-size="34" font-weight="800" letter-spacing="6">${label}</text><text x="400" y="268" text-anchor="middle" fill="${accent}" font-family="JetBrains Mono,monospace" font-size="13" letter-spacing="5">NIX NETWORK</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const PRESET_ARTWORKS: PresetArtworkOption[] = [
  { id: 'emerald-grid', label: 'Emerald Studio', dataUrl: makePresetSvg('#060b09', '#000000', '#00e676', 'STUDIO PACK') },
  { id: 'cyan-wave', label: 'Cyber Audio', dataUrl: makePresetSvg('#030910', '#000000', '#00e5ff', 'AUDIO LAB') },
  { id: 'purple-gfx', label: 'Creator GFX', dataUrl: makePresetSvg('#0d0514', '#000000', '#a855f7', 'GFX VAULT') },
  { id: 'gold-bundle', label: 'Agency Gold', dataUrl: makePresetSvg('#120c02', '#000000', '#f59e0b', 'PRO BUNDLE') },
  { id: 'crimson-edit', label: 'Velocity Edit', dataUrl: makePresetSvg('#140408', '#000000', '#ff3b5c', 'EDITING KIT') },
  { id: 'cobalt-web', label: 'Web Blueprint', dataUrl: makePresetSvg('#040a16', '#000000', '#3b82f6', 'WEB SYSTEM') },
];

export interface StudioSiteCopy {
  // Brand & Header
  brandName: string;
  navbarTagline: string;
  logoUrl: string;
  searchPlaceholder: string;
  announcementEnabled: boolean;
  announcementText: string;

  // Hero & Catalog Headings
  heroHeadline: string;
  heroSubtitle: string;
  heroCardSubtitle: string;
  ctaStoreLabel: string;
  ctaDiscordLabel: string;
  ctaServicesLabel: string;
  catalogHeadline: string;
  catalogSubtitle: string;

  // Card & Action Button Labels
  addToCartLabel: string;
  viewDetailsLabel: string;
  requestAccessLabel: string;
  checkoutNowLabel: string;

  // Cart, Checkout & Order Confirmation
  cartTitle: string;
  checkoutHeading: string;
  deliveryInstructions: string;
  directDiscordUrl: string;
  discordInviteUrl: string;
  orderConfirmedTitle: string;
  orderConfirmedMessage: string;
  orderReviewTitle: string;
  orderReviewSubtitle: string;
  orderTimerHours: number;
  orderTimerMode: 'countdown' | 'elapsed';

  // Past Orders & Client Desk
  pastOrdersTitle: string;
  pastOrdersSubtitle: string;
  pastOrdersDiscordTitle: string;
  pastOrdersDiscordSubtitle: string;
  pastOrdersDiscordCta: string;

  // Footer & Social Links
  footerBio: string;
  socialDiscordUrl: string;
  socialYoutubeUrl: string;
  socialInstagramUrl: string;
  socialEmail: string;
  copyrightText: string;
}

export interface StudioItemOverride {
  title?: string;
  category?: string;
  sectionId?: string;
  summary?: string;
  deliverables?: string[];
  turnaround?: string;
  price?: number;
  mrp?: number;
  image?: string;
  hidden?: boolean;
  featured?: boolean;
  unitLabel?: string;
  badge?: string;
  order?: number;
}

export type StudioItemSection = 'services' | 'store' | 'tools' | 'drops' | string;

export interface StudioCustomItem extends CatalogItem {
  section: StudioItemSection;
}

export interface StudioCmsConfig {
  pin: string;
  firebaseDbUrl: string;
  systemLogsWebhookUrl: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  accentColor: string;
  themeSettings: StudioThemeSettings;
  sections: StudioSectionConfig[];
  siteCopy: StudioSiteCopy;
  itemOverrides: Record<string, StudioItemOverride>;
  customItems: StudioCustomItem[];
}

export const DEFAULT_SITE_COPY: StudioSiteCopy = {
  brandName: 'Nix Network',
  navbarTagline: 'CREATIVE • DIGITAL • STRATEGY',
  logoUrl: '',
  searchPlaceholder: 'Search Nix Network...',
  announcementEnabled: false,
  announcementText:
    'Custom AI Beats & Creator Starters now live — fast 24–48h studio delivery.',

  heroHeadline: 'Everything Creators & Brands Need. Built From Scratch.',
  heroSubtitle:
    'High-retention Video Editing, 3D Thumbnails, Custom Discord Servers, Websites, Scripts, Original AI BGM, and Ready-to-Use GFX & SFX Packs.',
  heroCardSubtitle: 'Discord  •  Video  •  Graphics  •  Web  •  Audio',
  ctaStoreLabel: 'Browse Digital Store',
  ctaDiscordLabel: 'Discord Community',
  ctaServicesLabel: 'Explore Services',
  catalogHeadline: 'Choose what you want to build or download.',
  catalogSubtitle:
    'Combine freelance services, digital packs, and free creator tool requests in a single order.',

  addToCartLabel: 'Add to Cart',
  viewDetailsLabel: 'View Details',
  requestAccessLabel: 'Request Access',
  checkoutNowLabel: 'Confirm & Send Order',

  cartTitle: 'Your Cart',
  checkoutHeading: 'Complete Your Order',
  deliveryInstructions:
    'Orders are dispatched immediately to our production desk with your official high-resolution PNG receipt.',
  directDiscordUrl: OFFICIAL_DISCORD_INVITE,
  discordInviteUrl: OFFICIAL_DISCORD_INVITE,
  orderConfirmedTitle: 'Order Confirmed & Dispatched',
  orderConfirmedMessage:
    'Our production desk has received your brief and will reach out shortly.',
  orderReviewTitle: 'Your order is currently under review',
  orderReviewSubtitle:
    'Our production desk verifies briefs & responds within the estimated window.',
  orderTimerHours: 24,
  orderTimerMode: 'countdown',

  pastOrdersTitle: 'Past Orders',
  pastOrdersSubtitle: 'Track order status, download receipts & access client desk.',
  pastOrdersDiscordTitle: 'Nix Network Client Desk & Community',
  pastOrdersDiscordSubtitle:
    'Join our official Discord server for live project updates, asset drops & priority support.',
  pastOrdersDiscordCta: 'Join Discord',

  footerBio: 'Creative production, digital assets, and growth strategy for modern creators & brands.',
  socialDiscordUrl: OFFICIAL_DISCORD_INVITE,
  socialYoutubeUrl: YOUTUBE_CHANNEL_URL,
  socialInstagramUrl: '',
  socialEmail: CONTACT_EMAIL,
  copyrightText: `© ${new Date().getFullYear()} Nix Network`,
};

export function createDefaultCmsConfig(): StudioCmsConfig {
  return {
    pin: DEFAULT_OWNER_PIN,
    firebaseDbUrl: DEFAULT_FIREBASE_DB_URL,
    systemLogsWebhookUrl: DEFAULT_SYSTEM_LOGS_WEBHOOK_URL,
    telegramBotToken: DEFAULT_TELEGRAM_BOT_TOKEN,
    telegramChatId: DEFAULT_TELEGRAM_CHAT_ID,
    accentColor: '#00ff88',
    themeSettings: { ...DEFAULT_THEME_SETTINGS },
    sections: createDefaultSections(),
    siteCopy: { ...DEFAULT_SITE_COPY },
    itemOverrides: {},
    customItems: [],
  };
}

function hydrateCmsConfig(parsed: Partial<StudioCmsConfig>): StudioCmsConfig {
  const defaults = createDefaultCmsConfig();
  const storedPin = loadOwnerPin(
    typeof parsed.pin === 'string' && parsed.pin.trim().length >= 4
      ? parsed.pin.trim()
      : DEFAULT_OWNER_PIN
  );

  const rawAccent = typeof parsed.accentColor === 'string' ? parsed.accentColor.trim() : '';
  const accentColor =
    rawAccent === SPECTRUM_THEME_VALUE
      ? SPECTRUM_THEME_VALUE
      : rawAccent === RGB_CHROMA_THEME_VALUE
      ? RGB_CHROMA_THEME_VALUE
      : isValidHexColor(rawAccent)
      ? normalizeHex(rawAccent)
      : defaults.accentColor;

  const sections: StudioSectionConfig[] =
    Array.isArray(parsed.sections) && parsed.sections.length > 0
      ? parsed.sections
          .filter((s) => s && typeof s.id === 'string' && typeof s.label === 'string')
          .map((s) => ({
            id: s.id.trim(),
            label: s.label.trim() || s.id,
            icon: typeof s.icon === 'string' && s.icon.trim() ? s.icon.trim() : 'layers',
            notice: typeof s.notice === 'string' ? s.notice : '',
            hidden: Boolean(s.hidden),
            isCustom: Boolean(s.isCustom),
            filters: Array.isArray(s.filters)
              ? s.filters
                  .filter((f) => f && typeof f.id === 'string' && typeof f.label === 'string')
                  .map((f) => ({
                    id: f.id,
                    label: f.label.trim() || f.value,
                    value: (f.value || f.label).trim(),
                    icon: typeof f.icon === 'string' && f.icon.trim() ? f.icon.trim() : 'sparkles',
                    hidden: Boolean(f.hidden),
                    isCustom: Boolean(f.isCustom),
                  }))
              : [],
          }))
      : createDefaultSections();

  const themeSettings: StudioThemeSettings = {
    surfaceTone: parsed.themeSettings?.surfaceTone ?? DEFAULT_THEME_SETTINGS.surfaceTone,
    borderContrast: parsed.themeSettings?.borderContrast ?? DEFAULT_THEME_SETTINGS.borderContrast,
    badgeStyle: parsed.themeSettings?.badgeStyle ?? DEFAULT_THEME_SETTINGS.badgeStyle,
    fontStyle: parsed.themeSettings?.fontStyle ?? DEFAULT_THEME_SETTINGS.fontStyle,
    cardRadius: parsed.themeSettings?.cardRadius ?? DEFAULT_THEME_SETTINGS.cardRadius,
    gridDensity: parsed.themeSettings?.gridDensity ?? DEFAULT_THEME_SETTINGS.gridDensity,
    rgbCycleSpeed: normalizeRgbCycleSpeed(parsed.themeSettings?.rgbCycleSpeed),
  };

  const rawCopy = {
    ...DEFAULT_SITE_COPY,
    ...(parsed.siteCopy ?? {}),
  };
  const parsedHours = Number(rawCopy.orderTimerHours);
  const orderTimerHours =
    Number.isFinite(parsedHours) && parsedHours >= 1 && parsedHours <= 168
      ? Math.round(parsedHours)
      : DEFAULT_SITE_COPY.orderTimerHours;
  const orderTimerMode: 'countdown' | 'elapsed' =
    rawCopy.orderTimerMode === 'elapsed' ? 'elapsed' : 'countdown';

  const telegramBotToken =
    typeof parsed.telegramBotToken === 'string' && parsed.telegramBotToken.trim()
      ? parsed.telegramBotToken.trim()
      : typeof parsed.telegramBotToken === 'string' && parsed.telegramBotToken.trim() === ''
      ? ''
      : DEFAULT_TELEGRAM_BOT_TOKEN;

  const telegramChatId =
    typeof parsed.telegramChatId === 'string' && parsed.telegramChatId.trim()
      ? parsed.telegramChatId.trim()
      : typeof parsed.telegramChatId === 'string' && parsed.telegramChatId.trim() === ''
      ? ''
      : DEFAULT_TELEGRAM_CHAT_ID;

  return {
    pin: storedPin,
    firebaseDbUrl: sanitizeFirebaseDbUrl(parsed.firebaseDbUrl),
    systemLogsWebhookUrl: sanitizeWebhookUrl(parsed.systemLogsWebhookUrl),
    telegramBotToken,
    telegramChatId,
    accentColor,
    themeSettings,
    sections: sections.length > 0 ? sections : createDefaultSections(),
    siteCopy: {
      ...rawCopy,
      orderTimerHours,
      orderTimerMode,
    },
    itemOverrides:
      parsed.itemOverrides && typeof parsed.itemOverrides === 'object'
        ? parsed.itemOverrides
        : {},
    customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
  };
}

export function loadCmsConfig(): StudioCmsConfig {
  const defaults = createDefaultCmsConfig();
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return { ...defaults, pin: loadOwnerPin(DEFAULT_OWNER_PIN) };
    const parsed = JSON.parse(raw) as Partial<StudioCmsConfig>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...defaults, pin: loadOwnerPin(DEFAULT_OWNER_PIN) };
    }
    return hydrateCmsConfig(parsed);
  } catch {
    return { ...defaults, pin: loadOwnerPin(DEFAULT_OWNER_PIN) };
  }
}

export function saveCmsConfig(config: StudioCmsConfig): void {
  try {
    localStorage.setItem(CMS_STORAGE_KEY, JSON.stringify(config));
    if (config.pin && config.pin.trim().length >= 4) {
      saveOwnerPin(config.pin.trim());
    }
  } catch {
    // Storage quota reached (e.g., very large uploaded image)
  }
}

export function resetCmsConfig(): StudioCmsConfig {
  try {
    localStorage.removeItem(CMS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  const fresh = createDefaultCmsConfig();
  fresh.pin = loadOwnerPin(DEFAULT_OWNER_PIN);
  return fresh;
}

export function parseImportedCmsConfig(
  jsonText: string,
  currentPin: string
): { ok: true; config: StudioCmsConfig } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as Partial<StudioCmsConfig>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup file must contain a valid JSON object.' };
    }
    const hydrated = hydrateCmsConfig({ ...parsed, pin: currentPin });
    return { ok: true, config: hydrated };
  } catch {
    return { ok: false, error: 'Invalid JSON file. Could not parse backup.' };
  }
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

export function normalizeHex(hex: string): string {
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return `#${clean.toLowerCase()}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex).slice(1);
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function getContrastInk(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.56 ? '#000000' : '#ffffff';
}

export function mixHexWithWhite(hex: string, factor = 0.16): string {
  const { r, g, b } = hexToRgb(hex);
  const nr = Math.min(255, Math.round(r + (255 - r) * factor));
  const ng = Math.min(255, Math.round(g + (255 - g) * factor));
  const nb = Math.min(255, Math.round(b + (255 - b) * factor));
  return `rgb(${nr}, ${ng}, ${nb})`;
}

export function hslToRgb(
  hueDeg: number,
  saturation = 0.96,
  lightness = 0.58
): { r: number; g: number; b: number } {
  const h = ((hueDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, saturation));
  const l = Math.max(0, Math.min(1, lightness));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Computes WCAG-optimal high-contrast button text color (#000000 or #ffffff)
 * for any RGB foreground fill across the full 360° chroma cycle.
 */
export function getOptimalContrastInk(r: number, g: number, b: number): '#000000' | '#ffffff' {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  // Crossover point where black and white have equal WCAG contrast ratio: sqrt(1.05 * 0.05) - 0.05 ≈ 0.1791
  return lum > 0.1791 ? '#000000' : '#ffffff';
}

export function getActiveReceiptAccent(): {
  isSpectrum: boolean;
  isRgbChroma: boolean;
  hex: string;
} {
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioCmsConfig>;
      if (parsed.accentColor === RGB_CHROMA_THEME_VALUE) {
        const liveHue =
          typeof document !== 'undefined'
            ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--accent-hue'))
            : 152;
        const { r, g, b } = hslToRgb(Number.isFinite(liveHue) ? liveHue : 152);
        return { isSpectrum: true, isRgbChroma: true, hex: rgbToHex(r, g, b) };
      }
      if (parsed.accentColor === SPECTRUM_THEME_VALUE) {
        return { isSpectrum: true, isRgbChroma: false, hex: '#00e5ff' };
      }
      if (isValidHexColor(parsed.accentColor)) {
        return { isSpectrum: false, isRgbChroma: false, hex: normalizeHex(parsed.accentColor) };
      }
    }
  } catch {
    // Default emerald
  }
  return { isSpectrum: false, isRgbChroma: false, hex: '#00ff88' };
}

export function getGridDensityClass(density: GridDensity = 'balanced'): string {
  if (density === 'compact') return 'grid gap-4 md:grid-cols-2 lg:grid-cols-4';
  if (density === 'spacious') return 'grid gap-7 md:grid-cols-2';
  return 'grid gap-5 md:grid-cols-2 lg:grid-cols-3';
}

let rgbChromaRafId: number | null = null;
let rgbChromaLastTs = 0;
let rgbChromaHue = 152;
let rgbChromaSpeed: RgbCycleSpeed = 'normal';

function writeRgbChromaCssVars(hueDeg: number): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { r, g, b } = hslToRgb(hueDeg, 0.96, 0.58);
  const hex = rgbToHex(r, g, b);
  const ink = getOptimalContrastInk(r, g, b);
  const hover = `rgb(${Math.min(255, Math.round(r + (255 - r) * 0.18))}, ${Math.min(
    255,
    Math.round(g + (255 - g) * 0.18)
  )}, ${Math.min(255, Math.round(b + (255 - b) * 0.18))})`;

  root.style.setProperty('--accent-hue', hueDeg.toFixed(1));
  root.style.setProperty('--accent-color', hex);
  root.style.setProperty('--accent-primary', hex);
  root.style.setProperty('--accent-primary-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--accent-primary-ink', ink);
  root.style.setProperty('--accent-primary-hover', hover);
  root.style.setProperty('--accent-bg-fill', hex);
}

export function stopRgbChromaLoop(): void {
  if (rgbChromaRafId !== null && typeof window !== 'undefined') {
    window.cancelAnimationFrame(rgbChromaRafId);
  }
  rgbChromaRafId = null;
  rgbChromaLastTs = 0;
}

export function startRgbChromaLoop(speed: RgbCycleSpeed = 'normal'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  rgbChromaSpeed = normalizeRgbCycleSpeed(speed);

  const prefersReduced =
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (prefersReduced) {
    stopRgbChromaLoop();
    writeRgbChromaCssVars(190);
    return;
  }

  // Already cycling smoothly — speed update takes effect on the next frame with zero stutter
  if (rgbChromaRafId !== null) return;

  writeRgbChromaCssVars(rgbChromaHue);
  rgbChromaLastTs = performance.now();

  const tick = (now: number) => {
    const dtSec = Math.min(0.1, Math.max(0, (now - rgbChromaLastTs) / 1000));
    rgbChromaLastTs = now;
    const degPerSec = RGB_CYCLE_SPEED_DEG_PER_SEC[rgbChromaSpeed] ?? RGB_CYCLE_SPEED_DEG_PER_SEC.normal;
    rgbChromaHue = (rgbChromaHue + dtSec * degPerSec) % 360;
    writeRgbChromaCssVars(rgbChromaHue);
    rgbChromaRafId = window.requestAnimationFrame(tick);
  };

  rgbChromaRafId = window.requestAnimationFrame(tick);
}

/**
 * Applies the active brand palette + surface tone + border contrast +
 * badge style + typography + card radius live across the entire storefront.
 */
export function applyThemeColor(
  rawValue: string,
  settings: StudioThemeSettings = DEFAULT_THEME_SETTINGS
): void {
  if (typeof document === 'undefined') return;
  const isRgbChroma = rawValue === RGB_CHROMA_THEME_VALUE;
  const isSpectrum = rawValue === SPECTRUM_THEME_VALUE;
  const speed = normalizeRgbCycleSpeed(settings.rgbCycleSpeed);
  const root = document.documentElement;

  if (isRgbChroma) {
    root.dataset.rgbChroma = speed;
    startRgbChromaLoop(speed);
  } else {
    delete root.dataset.rgbChroma;
    stopRgbChromaLoop();
    const hex = isSpectrum
      ? '#00e5ff'
      : isValidHexColor(rawValue)
      ? normalizeHex(rawValue)
      : '#00ff88';
    const { r, g, b } = hexToRgb(hex);
    const rgb = `${r}, ${g}, ${b}`;
    const ink = isSpectrum ? '#000000' : getContrastInk(hex);
    const hover = mixHexWithWhite(hex, 0.18);

    root.style.setProperty('--accent-primary', hex);
    root.style.setProperty('--accent-color', hex);
    root.style.setProperty('--accent-primary-rgb', rgb);
    root.style.setProperty('--accent-primary-ink', ink);
    root.style.setProperty('--accent-primary-hover', hover);
    root.style.setProperty('--accent-bg-fill', isSpectrum ? SPECTRUM_GRADIENT : hex);
  }

  const hexForDefaultCheck =
    !isRgbChroma && !isSpectrum && isValidHexColor(rawValue)
      ? normalizeHex(rawValue)
      : '#00ff88';

  const bgMap: Record<SurfaceTone, { page: string; card: string }> = {
    obsidian: { page: '#000000', card: '#080808' },
    'emerald-night': { page: '#050807', card: '#080B0A' },
    graphite: { page: '#09090b', card: '#111114' },
  };
  const borderMap: Record<BorderContrast, string> = {
    subtle: '#141417',
    crisp: '#18181b',
    bold: '#2e2e36',
  };
  const radiusMap: Record<CardRadius, string> = {
    sharp: '0.5rem',
    rounded: '1rem',
    pill: '1.5rem',
  };

  const bg = bgMap[settings.surfaceTone] ?? bgMap.obsidian;
  const borderHex = borderMap[settings.borderContrast] ?? borderMap.crisp;
  const cardRadius = radiusMap[settings.cardRadius] ?? radiusMap.rounded;

  let styleEl = document.getElementById('nix-cms-theme') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'nix-cms-theme';
    document.head.appendChild(styleEl);
  }

  const isDefaultState =
    !isRgbChroma &&
    !isSpectrum &&
    hexForDefaultCheck === '#00ff88' &&
    settings.surfaceTone === 'obsidian' &&
    settings.borderContrast === 'crisp' &&
    settings.badgeStyle === 'emerald' &&
    settings.fontStyle === 'sans' &&
    settings.cardRadius === 'rounded';

  if (isDefaultState) {
    styleEl.textContent = '';
    return;
  }

  const primaryBgRule = isSpectrum
    ? `background: ${SPECTRUM_GRADIENT} !important;`
    : `background-color: var(--accent-primary) !important;`;

  const primaryHoverBgRule = isSpectrum
    ? `filter: brightness(1.08); background: ${SPECTRUM_GRADIENT} !important;`
    : `background-color: var(--accent-primary-hover) !important;`;

  const heroAmbientRule = isSpectrum
    ? `background: radial-gradient(circle, rgba(0,255,136,0.22) 0%, rgba(0,229,255,0.14) 34%, rgba(168,85,247,0.12) 60%, transparent 78%) !important;`
    : `background: radial-gradient(circle, rgba(var(--accent-primary-rgb), 0.24) 0%, rgba(var(--accent-primary-rgb), 0.08) 40%, transparent 72%) !important;`;

  const logoAmbientRule = isSpectrum
    ? `background: radial-gradient(circle at 50% 46%, rgba(0,229,255,0.18) 0%, rgba(168,85,247,0.1) 34%, rgba(0,0,0,0) 68%) !important;`
    : `background: radial-gradient(circle at 50% 46%, rgba(var(--accent-primary-rgb), 0.18) 0%, rgba(var(--accent-primary-rgb), 0.05) 32%, rgba(0,0,0,0) 68%) !important;`;

  const fontRule =
    settings.fontStyle === 'display'
      ? `body h1, body h2, body h3 { letter-spacing: -0.04em !important; font-weight: 800 !important; }`
      : '';

  const badgeRule =
    settings.badgeStyle === 'neutral'
      ? `.nix-badge-surface { background-color: rgba(255,255,255,0.06) !important; border-color: rgba(255,255,255,0.18) !important; color: #f4f4f5 !important; }`
      : settings.badgeStyle === 'tinted'
      ? `.nix-badge-surface { background-color: rgba(var(--accent-primary-rgb), 0.2) !important; border-color: rgba(var(--accent-primary-rgb), 0.55) !important; color: #ffffff !important; }`
      : '';

  const spectrumExtras = isSpectrum
    ? `
    .spotlight-card:hover {
      border-color: rgba(0, 229, 255, 0.42) !important;
      box-shadow: 0 12px 34px -18px rgba(168, 85, 247, 0.42), 0 0 18px -10px rgba(0, 255, 136, 0.35) !important;
    }
    `
    : '';

  const rgbChromaExtras = isRgbChroma
    ? `
    /* Lock color updates to native display Hz without transition lag */
    .btn-tactile,
    .spotlight-card {
      transition-property: transform, opacity !important;
    }
    .spotlight-card {
      border-color: rgba(var(--accent-primary-rgb), 0.22) !important;
    }
    .spotlight-card:hover,
    .spotlight-card:active,
    .spotlight-card:focus-within {
      border-color: rgba(var(--accent-primary-rgb), 0.58) !important;
      box-shadow: 0 12px 34px -18px rgba(var(--accent-primary-rgb), 0.48), 0 0 18px -10px rgba(var(--accent-primary-rgb), 0.35) !important;
    }
    /* Sync emerald status indicators & secondary hex highlights with live RGB hue */
    .text-\\[\\#00E676\\],
    .text-\\[\\#00e676\\],
    .text-\\[\\#00E676\\]\\/85 { color: var(--accent-color) !important; }
    .bg-\\[\\#00E676\\],
    .bg-\\[\\#00e676\\] { background-color: var(--accent-color) !important; color: var(--accent-primary-ink) !important; }
    .bg-\\[\\#00E676\\]\\/10,
    .bg-\\[\\#00E676\\]\\/12,
    .bg-\\[\\#00E676\\]\\/15 { background-color: rgba(var(--accent-primary-rgb), 0.14) !important; }
    .border-\\[\\#00E676\\],
    .border-\\[\\#00e676\\] { border-color: var(--accent-color) !important; }
    .border-\\[\\#00E676\\]\\/25,
    .border-\\[\\#00E676\\]\\/30,
    .border-\\[\\#00E676\\]\\/35,
    .border-\\[\\#00E676\\]\\/40,
    .border-\\[\\#00E676\\]\\/50,
    .border-\\[\\#00E676\\]\\/55 { border-color: rgba(var(--accent-primary-rgb), 0.45) !important; }
    .hover\\:border-\\[\\#00E676\\]\\/50:hover { border-color: rgba(var(--accent-primary-rgb), 0.6) !important; }
    .hover\\:text-\\[\\#00E676\\]:hover { color: var(--accent-color) !important; }
    .nix-live-dot { background-color: var(--accent-color) !important; }
    `
    : '';

  const surfaceExtras =
    settings.surfaceTone !== 'obsidian'
      ? `
      body, .bg-black { background-color: ${bg.page} !important; }
      .spotlight-card, .bg-\\[\\#080808\\] { background-color: ${bg.card} !important; }
      `
      : '';

  const borderExtras =
    settings.borderContrast !== 'crisp' && !isRgbChroma
      ? `.spotlight-card, .border-\\[\\#18181b\\] { border-color: ${borderHex} !important; }`
      : '';

  const radiusExtras =
    settings.cardRadius !== 'rounded'
      ? `.spotlight-card { border-radius: ${cardRadius} !important; }`
      : '';

  styleEl.textContent = `
    .text-\\[\\#00ff88\\] { color: var(--accent-primary) !important; }
    .hover\\:text-\\[\\#00ff88\\]:hover { color: var(--accent-primary) !important; }
    .text-\\[\\#10b981\\] { color: rgba(var(--accent-primary-rgb), 0.88) !important; }

    .bg-\\[\\#00ff88\\] { ${primaryBgRule} color: var(--accent-primary-ink) !important; }
    .hover\\:bg-\\[\\#19ff96\\]:hover { ${primaryHoverBgRule} color: var(--accent-primary-ink) !important; }
    .bg-\\[\\#00ff88\\].text-black { color: var(--accent-primary-ink) !important; }
    .bg-\\[\\#00ff88\\].text-black svg { color: var(--accent-primary-ink) !important; }
    .bg-\\[\\#00ff88\\]\\/10 { background-color: rgba(var(--accent-primary-rgb), 0.10) !important; }
    .bg-\\[\\#00ff88\\]\\/12 { background-color: rgba(var(--accent-primary-rgb), 0.12) !important; }
    .bg-\\[\\#00ff88\\]\\/15 { background-color: rgba(var(--accent-primary-rgb), 0.15) !important; }
    .bg-\\[\\#00ff88\\]\\/\\[0\\.04\\] { background-color: rgba(var(--accent-primary-rgb), 0.04) !important; }
    .hover\\:bg-\\[\\#00ff88\\]:hover { ${primaryBgRule} color: var(--accent-primary-ink) !important; }
    .hover\\:bg-\\[\\#00ff88\\]:hover svg { color: var(--accent-primary-ink) !important; }
    .hover\\:bg-\\[\\#00ff88\\]\\/10:hover { background-color: rgba(var(--accent-primary-rgb), 0.10) !important; }

    .border-\\[\\#00ff88\\] { border-color: var(--accent-primary) !important; }
    .border-\\[\\#00ff88\\]\\/15 { border-color: rgba(var(--accent-primary-rgb), 0.15) !important; }
    .border-\\[\\#00ff88\\]\\/20 { border-color: rgba(var(--accent-primary-rgb), 0.20) !important; }
    .border-\\[\\#00ff88\\]\\/25 { border-color: rgba(var(--accent-primary-rgb), 0.25) !important; }
    .border-\\[\\#00ff88\\]\\/30 { border-color: rgba(var(--accent-primary-rgb), 0.30) !important; }
    .border-\\[\\#00ff88\\]\\/35 { border-color: rgba(var(--accent-primary-rgb), 0.35) !important; }
    .border-\\[\\#00ff88\\]\\/40 { border-color: rgba(var(--accent-primary-rgb), 0.40) !important; }
    .border-\\[\\#00ff88\\]\\/45 { border-color: rgba(var(--accent-primary-rgb), 0.45) !important; }
    .border-\\[\\#00ff88\\]\\/50 { border-color: rgba(var(--accent-primary-rgb), 0.50) !important; }
    .border-\\[\\#00ff88\\]\\/55 { border-color: rgba(var(--accent-primary-rgb), 0.55) !important; }
    .border-\\[\\#00ff88\\]\\/70 { border-color: rgba(var(--accent-primary-rgb), 0.70) !important; }
    .hover\\:border-\\[\\#00ff88\\]:hover { border-color: var(--accent-primary) !important; }
    .hover\\:border-\\[\\#00ff88\\]\\/40:hover { border-color: rgba(var(--accent-primary-rgb), 0.40) !important; }
    .hover\\:border-\\[\\#00ff88\\]\\/50:hover { border-color: rgba(var(--accent-primary-rgb), 0.50) !important; }
    .focus\\:border-\\[\\#00ff88\\]\\/50:focus { border-color: rgba(var(--accent-primary-rgb), 0.50) !important; }
    .focus\\:border-\\[\\#00ff88\\]\\/60:focus { border-color: rgba(var(--accent-primary-rgb), 0.60) !important; }
    .focus\\:border-\\[\\#00ff88\\]\\/70:focus { border-color: rgba(var(--accent-primary-rgb), 0.70) !important; }
    .focus-within\\:border-\\[\\#00ff88\\]\\/70:focus-within { border-color: rgba(var(--accent-primary-rgb), 0.70) !important; }
    .focus-within\\:ring-\\[\\#00ff88\\]\\/20:focus-within { --tw-ring-color: rgba(var(--accent-primary-rgb), 0.20) !important; }
    .focus\\:ring-\\[\\#00ff88\\]\\/20:focus { --tw-ring-color: rgba(var(--accent-primary-rgb), 0.20) !important; }

    .shadow-\\[0_0_28px_rgba\\(0\\,255\\,136\\,0\\.28\\)\\],
    .shadow-\\[0_0_30px_rgba\\(0\\,255\\,136\\,0\\.28\\)\\],
    .shadow-\\[0_0_28px_rgba\\(0\\,255\\,136\\,0\\.24\\)\\],
    .shadow-\\[0_0_28px_rgba\\(0\\,255\\,136\\,0\\.25\\)\\],
    .shadow-\\[0_0_40px_rgba\\(0\\,255\\,136\\,0\\.12\\)\\] {
      box-shadow: 0 0 28px rgba(var(--accent-primary-rgb), 0.26) !important;
    }

    .via-\\[\\#00ff88\\] { --tw-gradient-via: var(--accent-primary) !important; }
    .nix-hero-ambient { ${heroAmbientRule} }
    .nix-logo-ambient { ${logoAmbientRule} }
    ${surfaceExtras}
    ${borderExtras}
    ${radiusExtras}
    ${fontRule}
    ${badgeRule}
    ${spectrumExtras}
    ${rgbChromaExtras}
  `;
}

export function getDiscountMeta(
  price: number,
  mrp?: number
): { hasDiscount: boolean; saveAmount: number; percentOff: number } {
  if (typeof mrp !== 'number' || !Number.isFinite(mrp) || mrp <= price || mrp <= 0) {
    return { hasDiscount: false, saveAmount: 0, percentOff: 0 };
  }
  const saveAmount = Math.round(mrp - price);
  const percentOff = Math.round(((mrp - price) / mrp) * 100);
  return { hasDiscount: true, saveAmount, percentOff };
}

export interface ResolvedCatalogItem extends CatalogItem {
  sectionId: string;
  orderIndex: number;
}

export function applyOverrideToItem(
  item: CatalogItem,
  defaultSectionId: string,
  defaultOrder: number,
  override?: StudioItemOverride
): ResolvedCatalogItem {
  if (!override) {
    return { ...item, sectionId: defaultSectionId, orderIndex: defaultOrder };
  }
  const nextPrice =
    typeof override.price === 'number' && Number.isFinite(override.price) && override.price >= 0
      ? Math.round(override.price)
      : item.price;

  const isFree = item.isRequestOnly
    ? item.isFree
    : override.price !== undefined
    ? nextPrice === 0
    : item.isFree;

  const nextPriceLabel = item.isRequestOnly
    ? item.priceLabel
    : nextPrice === 0
    ? item.isFreeDrop
      ? '₹0'
      : 'FREE'
    : formatInr(nextPrice);

  const deliverables =
    Array.isArray(override.deliverables) && override.deliverables.length > 0
      ? override.deliverables.map((d) => d.trim()).filter(Boolean)
      : item.deliverables;

  return {
    ...item,
    sectionId:
      override.sectionId && override.sectionId.trim()
        ? override.sectionId.trim()
        : defaultSectionId,
    orderIndex: typeof override.order === 'number' ? override.order : defaultOrder,
    title:
      override.title !== undefined && override.title.trim() ? override.title.trim() : item.title,
    category:
      override.category !== undefined && override.category.trim()
        ? override.category.trim()
        : item.category,
    summary:
      override.summary !== undefined && override.summary.trim()
        ? override.summary.trim()
        : item.summary,
    deliverables,
    turnaround:
      override.turnaround !== undefined
        ? override.turnaround.trim() || undefined
        : item.turnaround,
    price: nextPrice,
    priceLabel: nextPriceLabel,
    isFree,
    mrp:
      override.mrp !== undefined
        ? override.mrp > 0
          ? Math.round(override.mrp)
          : undefined
        : item.mrp,
    image:
      override.image !== undefined
        ? override.image.trim() || undefined
        : item.image,
    hidden: override.hidden !== undefined ? override.hidden : item.hidden,
    featured: override.featured !== undefined ? override.featured : item.featured,
    unitLabel:
      override.unitLabel !== undefined && override.unitLabel.trim()
        ? override.unitLabel.trim()
        : item.unitLabel,
    badge:
      override.badge !== undefined
        ? override.badge.trim() || undefined
        : item.badge,
  };
}

export function resolveCatalogWithCms(config: StudioCmsConfig) {
  const sortItems = (list: ResolvedCatalogItem[]) =>
    [...list].sort((a, b) => a.orderIndex - b.orderIndex);

  const builtIns: ResolvedCatalogItem[] = [
    ...SERVICES.map((item, idx) =>
      applyOverrideToItem(item, 'services', idx, config.itemOverrides[item.id])
    ),
    ...STORE_ASSETS.map((item, idx) =>
      applyOverrideToItem(item, 'store', idx, config.itemOverrides[item.id])
    ),
    ...TOOL_HUB_ITEMS.map((item, idx) =>
      applyOverrideToItem(item, 'tools', idx, config.itemOverrides[item.id])
    ),
  ];

  const customResolved: ResolvedCatalogItem[] = config.customItems
    .filter((c) => c.section !== 'drops')
    .map((c, idx) =>
      applyOverrideToItem(c, c.section, 1000 + idx, config.itemOverrides[c.id])
    );

  const combined = [...builtIns, ...customResolved];

  const allServices = sortItems(combined.filter((i) => i.sectionId === 'services'));
  const allStoreAssets = sortItems(combined.filter((i) => i.sectionId === 'store'));
  const allToolItems = sortItems(combined.filter((i) => i.sectionId === 'tools'));

  const bySectionId: Record<string, ResolvedCatalogItem[]> = {};
  const visibleBySectionId: Record<string, ResolvedCatalogItem[]> = {};
  for (const sec of config.sections) {
    const items = sortItems(combined.filter((i) => i.sectionId === sec.id));
    bySectionId[sec.id] = items;
    visibleBySectionId[sec.id] = items.filter((i) => !i.hidden);
  }

  const allCommunityDrops = sortItems([
    ...COMMUNITY_DROPS.map((item, idx) =>
      applyOverrideToItem(item, 'drops', idx, config.itemOverrides[item.id])
    ),
    ...config.customItems
      .filter((c) => c.section === 'drops')
      .map((c, idx) =>
        applyOverrideToItem(c, 'drops', 1000 + idx, config.itemOverrides[c.id])
      ),
  ]);

  const allBgmMoods: BgmMoodPreset[] = BGM_MOODS.map((mood) => {
    const ov = config.itemOverrides[`bgm:${mood.id}`];
    if (!ov) return mood;
    const nextPrice =
      typeof ov.price === 'number' && Number.isFinite(ov.price) && ov.price >= 0
        ? Math.round(ov.price)
        : mood.price;
    return {
      ...mood,
      label: ov.title !== undefined && ov.title.trim() ? ov.title.trim() : mood.label,
      useCase:
        ov.category !== undefined && ov.category.trim() ? ov.category.trim() : mood.useCase,
      description:
        ov.summary !== undefined && ov.summary.trim() ? ov.summary.trim() : mood.description,
      price: nextPrice,
      mrp:
        ov.mrp !== undefined ? (ov.mrp > 0 ? Math.round(ov.mrp) : undefined) : mood.mrp,
      image: ov.image !== undefined ? ov.image.trim() || undefined : mood.image,
      hidden: ov.hidden !== undefined ? ov.hidden : mood.hidden,
      featured: ov.featured !== undefined ? ov.featured : mood.featured,
    };
  });

  const services = allServices.filter((i) => !i.hidden);
  const storeAssets = allStoreAssets.filter((i) => !i.hidden);
  const toolItems = allToolItems.filter((i) => !i.hidden);
  const communityDrops = allCommunityDrops.filter((i) => !i.hidden);
  const bgmMoods = allBgmMoods.filter((m) => !m.hidden);

  const visibleSections = config.sections.filter((s) => !s.hidden);
  const allActiveItems = combined.filter((i) => !i.hidden);

  return {
    allItems: combined,
    allServices,
    allStoreAssets,
    allToolItems,
    allCommunityDrops,
    allBgmMoods,
    services,
    storeAssets,
    toolItems,
    communityDrops,
    bgmMoods: bgmMoods.length > 0 ? bgmMoods : allBgmMoods,
    visibleSections: visibleSections.length > 0 ? visibleSections : config.sections.slice(0, 1),
    bySectionId,
    visibleBySectionId,
    allVisibleCatalog: [...allActiveItems, ...communityDrops],
  };
}

/**
 * Compresses a user-selected image file into a lightweight JPEG data URL
 * so thumbnails fit reliably inside localStorage.
 */
export function compressImageToDataUrl(file: File, maxWidth = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#050505';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          resolve(canvas.toDataURL('image/png'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function buildGithubExportPayload(config: StudioCmsConfig): string {
  const safeExport = {
    exportedAt: new Date().toISOString(),
    version: 2,
    firebaseDbUrl: sanitizeFirebaseDbUrl(config.firebaseDbUrl),
    systemLogsWebhookUrl: sanitizeWebhookUrl(config.systemLogsWebhookUrl),
    accentColor: config.accentColor,
    themeSettings: config.themeSettings,
    sections: config.sections,
    siteCopy: config.siteCopy,
    itemOverrides: config.itemOverrides,
    customItems: config.customItems,
  };
  return JSON.stringify(safeExport, null, 2);
}

export function downloadCmsConfigBackup(config: StudioCmsConfig): void {
  const json = buildGithubExportPayload(config);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `nix-network-site-config-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
