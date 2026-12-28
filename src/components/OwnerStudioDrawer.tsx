import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  CopyPlus,
  Database,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Type,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { formatInr } from '../data/catalog';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';
import {
  DEFAULT_FIREBASE_DB_URL,
  DEFAULT_SITE_COPY,
  DEFAULT_TELEGRAM_BOT_TOKEN,
  DEFAULT_TELEGRAM_CHAT_ID,
  DEFAULT_THEME_SETTINGS,
  PRESET_ARTWORKS,
  RGB_CHROMA_THEME_VALUE,
  SPECTRUM_THEME_VALUE,
  THEME_PRESETS,
  applyThemeColor,
  buildGithubExportPayload,
  compressImageToDataUrl,
  createDefaultCmsConfig,
  downloadCmsConfigBackup,
  getDiscountMeta,
  isValidHexColor,
  normalizeHex,
  normalizeRgbCycleSpeed,
  parseImportedCmsConfig,
  resolveCatalogWithCms,
  sanitizeFirebaseDbUrl,
  sanitizeWebhookUrl,
  type BadgeStyle,
  type BorderContrast,
  type RgbCycleSpeed,
  type CardRadius,
  type FontStyle,
  type GridDensity,
  type StudioCmsConfig,
  type StudioCustomItem,
  type StudioItemOverride,
  type StudioSiteCopy,
  type StudioThemeSettings,
  type SurfaceTone,
} from '../utils/studioCms';
import {
  fetchAllBlockedUsersFromFirebase,
  fetchAllOrdersFromFirebase,
  fetchAllSystemLogsFromFirebase,
  fetchSecuritySettingsFromFirebase,
  subscribeOwnerAllOrdersLive,
  testFirebaseConnection,
} from '../utils/firebaseSync';
import { SecurityGovernancePanel } from './SecurityGovernancePanel';
import { ActivityLogsTab } from './ActivityLogsTab';
import { OrdersCommandTab } from './OrdersCommandTab';
import { BlockedUsersManager } from './BlockedUsersManager';
import { StudioSectionsManager } from './StudioSectionsManager';
import { IDLE_AUTO_LOCK_MS } from '../utils/securityAuth';
import {
  appendAuditLog,
  loadAuditLogs,
  subscribeAuditLogs,
  type AuditLogEntry,
} from '../utils/auditLogs';
import { useDebouncedValue } from '../utils/useDebouncedValue';

export type StudioTab = 'catalog' | 'orders' | 'copy' | 'theme' | 'security' | 'logs';

interface OwnerStudioDrawerProps {
  open: boolean;
  config: StudioCmsConfig;
  initialTab?: StudioTab;
  onClose: () => void;
  onSaveConfig: (next: StudioCmsConfig) => void;
  onResetFactory: () => void;
  onLockExit?: (reason?: string) => void;
}

type CatalogSubView = 'items' | 'sections';
type CopyGroupId = 'brand' | 'hero' | 'notices' | 'checkout' | 'pastorders' | 'footer';

const BADGE_OPTIONS = ['', 'POPULAR', 'NEW', 'FREE', 'LIMITED', 'CREATOR ACCESS • ₹99'];

interface UnifiedEditableItem {
  key: string;
  sectionId: string;
  sectionLabel: string;
  title: string;
  category: string;
  summary: string;
  deliverables: string[];
  turnaround: string;
  badge: string;
  price: number;
  mrp?: number;
  image?: string;
  hidden: boolean;
  featured: boolean;
  isCustom?: boolean;
  isBgm?: boolean;
  isRequestOnly?: boolean;
  orderIndex: number;
}

export function OwnerStudioDrawer({
  open,
  config,
  initialTab,
  onClose,
  onSaveConfig,
  onResetFactory,
  onLockExit,
}: OwnerStudioDrawerProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab ?? 'catalog');
  const lastActiveRef = useRef<number>(Date.now());
  const lockExitRef = useRef(onLockExit);
  lockExitRef.current = onLockExit;

  // 30-minute idle auto-lock for Owner Studio
  useEffect(() => {
    if (!open) return;
    lastActiveRef.current = Date.now();
    const markActive = () => {
      lastActiveRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    const checkId = window.setInterval(() => {
      if (Date.now() - lastActiveRef.current >= IDLE_AUTO_LOCK_MS) {
        lockExitRef.current?.('Session auto-locked after 30 minutes of inactivity.');
      }
    }, 30_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(checkId);
    };
  }, [open]);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const tabButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [tabIndicator, setTabIndicator] = useState({ x: 0, width: 0 });
  const [catalogSubView, setCatalogSubView] = useState<CatalogSubView>('items');
  const [openCopyGroup, setOpenCopyGroup] = useState<CopyGroupId>('brand');

  const [draft, setDraft] = useState<StudioCmsConfig>(config);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 90);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [addingItem, setAddingItem] = useState(false);

  // Add new item state
  const [newSectionId, setNewSectionId] = useState<string>(config.sections[0]?.id ?? 'services');
  const [newCategory, setNewCategory] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newDeliverables, setNewDeliverables] = useState(
    'Official Nix Network quality delivery\nDirect Discord & Order Pass support'
  );
  const [newTurnaround, setNewTurnaround] = useState('24–48 hrs');
  const [newBadge, setNewBadge] = useState('');
  const [newPrice, setNewPrice] = useState('149');
  const [newMrp, setNewMrp] = useState('');
  const [newImage, setNewImage] = useState('');
  const [newFeatured, setNewFeatured] = useState(false);

  // Feedback & backup states
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedGithub, setCopiedGithub] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [hexInput, setHexInput] = useState(config.accentColor);
  const [confirmReset, setConfirmReset] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState(false);
  const [testingFirebase, setTestingFirebase] = useState(false);
  const [firebaseTestResult, setFirebaseTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => loadAuditLogs());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setAuditLogs(loadAuditLogs());
    return subscribeAuditLogs(() => {
      setAuditLogs(loadAuditLogs());
    });
  }, []);

  // Keep live pending Orders count updated across all Owner Studio tabs when drawer is open
  useEffect(() => {
    if (!open) return;
    return subscribeOwnerAllOrdersLive((records) => {
      const pending = records.filter(
        (rec) =>
          rec.status !== 'rejected' &&
          rec.deliveryStatus !== 'delivered' &&
          !rec.deliveredAt &&
          (rec.status === 'reviewing' || !rec.claimedAt)
      ).length;
      setPendingOrdersCount(pending);
    });
  }, [open]);

  useEffect(() => {
    if (open) {
      if (initialTab) setActiveTab(initialTab);
      setDraft(config);
      setHexInput(
        config.accentColor === RGB_CHROMA_THEME_VALUE
          ? 'RGB CHROMA'
          : config.accentColor === SPECTRUM_THEME_VALUE
          ? 'SPECTRUM'
          : config.accentColor
      );
      setSavedFeedback(false);
      setCopiedGithub(false);
      setConfirmReset(false);
      setUploadError(null);
      setBackupStatus(null);
      setAuditLogs(loadAuditLogs());
      if (config.sections.length > 0 && !config.sections.some((s) => s.id === newSectionId)) {
        setNewSectionId(config.sections[0].id);
      }
    }
  }, [open, config, initialTab]);

  const handleClose = () => {
    applyThemeColor(config.accentColor, config.themeSettings);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const resolvedDraft = useMemo(() => resolveCatalogWithCms(draft), [draft]);

  const sectionLabelMap = useMemo(() => {
    const m: Record<string, string> = { bgm: 'Audio Beat', drops: 'Free Drop' };
    for (const s of draft.sections) m[s.id] = s.label;
    return m;
  }, [draft.sections]);

  const unifiedItems = useMemo<UnifiedEditableItem[]>(() => {
    const customIds = new Set(draft.customItems.map((c) => c.id));
    const list: UnifiedEditableItem[] = [
      ...resolvedDraft.allItems.map((item) => ({
        key: item.id,
        sectionId: item.sectionId,
        sectionLabel: sectionLabelMap[item.sectionId] ?? item.sectionId,
        title: item.title,
        category: item.category,
        summary: item.summary,
        deliverables: item.deliverables,
        turnaround: item.turnaround ?? '',
        badge: item.badge ?? '',
        price: item.price,
        mrp: item.mrp,
        image: item.image,
        hidden: Boolean(item.hidden),
        featured: Boolean(item.featured),
        isCustom: customIds.has(item.id),
        isRequestOnly: Boolean(item.isRequestOnly),
        orderIndex: item.orderIndex,
      })),
      ...resolvedDraft.allBgmMoods.map((mood, idx) => ({
        key: `bgm:${mood.id}`,
        sectionId: 'bgm',
        sectionLabel: 'Audio Beat',
        title: mood.label,
        category: mood.useCase,
        summary: mood.description,
        deliverables: [],
        turnaround: '',
        badge: '',
        price: mood.price,
        mrp: mood.mrp,
        image: mood.image,
        hidden: Boolean(mood.hidden),
        featured: Boolean(mood.featured),
        isBgm: true,
        orderIndex: 500 + idx,
      })),
      ...resolvedDraft.allCommunityDrops.map((item) => ({
        key: item.id,
        sectionId: 'drops',
        sectionLabel: 'Free Drop',
        title: item.title,
        category: item.category,
        summary: item.summary,
        deliverables: item.deliverables,
        turnaround: item.turnaround ?? '',
        badge: item.badge ?? '',
        price: item.price,
        mrp: item.mrp,
        image: item.image,
        hidden: Boolean(item.hidden),
        featured: Boolean(item.featured),
        isCustom: customIds.has(item.id),
        orderIndex: item.orderIndex,
      })),
    ];

    const q = debouncedSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (sectionFilter !== 'all' && item.sectionId !== sectionFilter) return false;
      if (!q) return true;
      return `${item.title} ${item.category} ${item.summary} ${item.sectionLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [resolvedDraft, draft.customItems, sectionLabelMap, debouncedSearch, sectionFilter]);

  const updateOverride = (key: string, patch: StudioItemOverride) => {
    setDraft((prev) => ({
      ...prev,
      itemOverrides: {
        ...prev.itemOverrides,
        [key]: {
          ...(prev.itemOverrides[key] ?? {}),
          ...patch,
        },
      },
    }));
  };

  const updateSiteCopy = (patch: Partial<StudioSiteCopy>) => {
    setDraft((prev) => ({
      ...prev,
      siteCopy: { ...prev.siteCopy, ...patch },
    }));
  };

  const updateThemeSettings = (patch: Partial<StudioThemeSettings>) => {
    setDraft((prev) => {
      const nextSettings = { ...prev.themeSettings, ...patch };
      applyThemeColor(prev.accentColor, nextSettings);
      return { ...prev, themeSettings: nextSettings };
    });
  };

  const handleSaveLive = () => {
    const resolvedAccent =
      draft.accentColor === RGB_CHROMA_THEME_VALUE
        ? RGB_CHROMA_THEME_VALUE
        : draft.accentColor === SPECTRUM_THEME_VALUE
        ? SPECTRUM_THEME_VALUE
        : isValidHexColor(draft.accentColor)
        ? normalizeHex(draft.accentColor)
        : '#00ff88';
    const cleanConfig: StudioCmsConfig = {
      ...draft,
      firebaseDbUrl: sanitizeFirebaseDbUrl(draft.firebaseDbUrl),
      systemLogsWebhookUrl: sanitizeWebhookUrl(draft.systemLogsWebhookUrl),
      telegramBotToken:
        typeof draft.telegramBotToken === 'string'
          ? draft.telegramBotToken.trim()
          : DEFAULT_TELEGRAM_BOT_TOKEN,
      telegramChatId:
        typeof draft.telegramChatId === 'string'
          ? draft.telegramChatId.trim()
          : DEFAULT_TELEGRAM_CHAT_ID,
      accentColor: resolvedAccent,
    };
    setDraft(cleanConfig);
    applyThemeColor(cleanConfig.accentColor, cleanConfig.themeSettings);
    onSaveConfig(cleanConfig);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const [ordersRes] = await Promise.allSettled([
        fetchAllOrdersFromFirebase(draft.firebaseDbUrl),
        fetchSecuritySettingsFromFirebase(draft.firebaseDbUrl),
        fetchAllSystemLogsFromFirebase(draft.firebaseDbUrl),
        fetchAllBlockedUsersFromFirebase(draft.firebaseDbUrl),
      ]);
      if (ordersRes.status === 'fulfilled') {
        const pending = ordersRes.value.filter(
          (rec) =>
            rec.status !== 'rejected' &&
            rec.deliveryStatus !== 'delivered' &&
            !rec.deliveredAt &&
            (rec.status === 'reviewing' || !rec.claimedAt)
        ).length;
        setPendingOrdersCount(pending);
      }
      setRefreshFeedback(true);
      window.setTimeout(() => setRefreshFeedback(false), 2200);
    } finally {
      setRefreshing(false);
    }
  };

  const handleTestFirebase = async () => {
    if (testingFirebase) return;
    setTestingFirebase(true);
    setFirebaseTestResult(null);
    try {
      const normalizedUrl = sanitizeFirebaseDbUrl(draft.firebaseDbUrl);
      const result = await testFirebaseConnection(normalizedUrl);
      setFirebaseTestResult({ ok: result.ok, message: result.message });
    } finally {
      setTestingFirebase(false);
    }
  };

  const handleLiveThemePick = (rawValue: string) => {
    if (rawValue === RGB_CHROMA_THEME_VALUE) {
      setHexInput('RGB CHROMA');
      setDraft((prev) => {
        applyThemeColor(RGB_CHROMA_THEME_VALUE, prev.themeSettings);
        return { ...prev, accentColor: RGB_CHROMA_THEME_VALUE };
      });
      return;
    }
    if (rawValue === SPECTRUM_THEME_VALUE) {
      setHexInput('SPECTRUM');
      setDraft((prev) => {
        applyThemeColor(SPECTRUM_THEME_VALUE, prev.themeSettings);
        return { ...prev, accentColor: SPECTRUM_THEME_VALUE };
      });
      return;
    }
    setHexInput(rawValue);
    if (isValidHexColor(rawValue)) {
      const normalized = normalizeHex(rawValue);
      setDraft((prev) => {
        applyThemeColor(normalized, prev.themeSettings);
        return { ...prev, accentColor: normalized };
      });
    }
  };

  const handleResetThemeDefault = () => {
    setHexInput('#00e676');
    setDraft((prev) => {
      const next = {
        ...prev,
        accentColor: '#00e676',
        themeSettings: { ...DEFAULT_THEME_SETTINGS },
      };
      applyThemeColor(next.accentColor, next.themeSettings);
      return next;
    });
  };

  const handleUploadTrigger = (targetKey: string) => {
    setUploadError(null);
    uploadTargetKeyRef.current = targetKey;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !uploadTargetKeyRef.current) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a valid image file (PNG, JPG, or WebP).');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file, 720);
      if (uploadTargetKeyRef.current === '__NEW__') {
        setNewImage(dataUrl);
      } else if (uploadTargetKeyRef.current === '__LOGO__') {
        updateSiteCopy({ logoUrl: dataUrl });
      } else {
        updateOverride(uploadTargetKeyRef.current, { image: dataUrl });
      }
      setUploadError(null);
    } catch {
      setUploadError('Could not process that image file. Try a smaller image.');
    }
  };

  const handleAddNewItem = () => {
    const title = newTitle.trim();
    if (!title) return;
    const priceNum = Math.max(0, Math.round(Number(newPrice) || 0));
    const mrpNum = newMrp.trim() ? Math.max(0, Math.round(Number(newMrp) || 0)) : 0;
    const sec = draft.sections.find((s) => s.id === newSectionId);
    const defaultCategory = sec?.filters[0]?.value ?? sec?.label ?? 'General';
    const id = `custom-${newSectionId}-${Date.now().toString(36)}`;
    const hub = newSectionId === 'store' || newSectionId === 'drops' ? 'store' : newSectionId === 'tools' ? 'tools' : 'services';

    const deliverables = newDeliverables
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const item: StudioCustomItem = {
      id,
      section: newSectionId,
      hub: hub as StudioCustomItem['hub'],
      category: newCategory.trim() || defaultCategory,
      title,
      summary: newSummary.trim() || 'Custom Nix Network offering crafted to order.',
      deliverables: deliverables.length > 0 ? deliverables : ['Official Nix Network quality delivery'],
      turnaround: newTurnaround.trim() || undefined,
      badge: newBadge.trim() || undefined,
      price: priceNum,
      priceLabel: priceNum === 0 ? (newSectionId === 'drops' ? '₹0' : 'FREE') : formatInr(priceNum),
      mrp: mrpNum > 0 ? mrpNum : undefined,
      image: newImage.trim() || undefined,
      isFree: priceNum === 0,
      isFreeDrop: newSectionId === 'drops' && priceNum === 0,
      isRequestOnly: newSectionId === 'tools' && priceNum === 0,
      featured: newFeatured,
      unitLabel: newSectionId === 'drops' ? 'free drop' : newSectionId === 'store' ? 'one-time' : 'starting',
    };

    setDraft((prev) => ({
      ...prev,
      customItems: [item, ...prev.customItems],
    }));
    setNewTitle('');
    setNewSummary('');
    setNewBadge('');
    setNewMrp('');
    setNewImage('');
    setNewFeatured(false);
    setAddingItem(false);
    setExpandedKey(id);
  };

  const handleDuplicateItem = (source: UnifiedEditableItem) => {
    if (source.isBgm) return;
    const id = `custom-copy-${Date.now().toString(36)}`;
    const hub = source.sectionId === 'store' || source.sectionId === 'drops' ? 'store' : source.sectionId === 'tools' ? 'tools' : 'services';
    const cloned: StudioCustomItem = {
      id,
      section: source.sectionId,
      hub: hub as StudioCustomItem['hub'],
      category: source.category,
      title: `${source.title} (Copy)`,
      summary: source.summary,
      deliverables: source.deliverables.length > 0 ? [...source.deliverables] : ['Official Nix Network quality delivery'],
      turnaround: source.turnaround || undefined,
      badge: source.badge || undefined,
      price: source.price,
      priceLabel: source.price === 0 ? 'FREE' : formatInr(source.price),
      mrp: source.mrp,
      image: source.image,
      isFree: source.price === 0,
      isFreeDrop: source.sectionId === 'drops' && source.price === 0,
      isRequestOnly: source.isRequestOnly,
      featured: source.featured,
      hidden: false,
      unitLabel: source.sectionId === 'store' ? 'one-time' : 'starting',
    };
    setDraft((prev) => ({ ...prev, customItems: [cloned, ...prev.customItems] }));
    setExpandedKey(id);
  };

  const handleMoveItem = (item: UnifiedEditableItem, delta: number) => {
    if (item.isBgm) return;
    const siblings = unifiedItems.filter((i) => i.sectionId === item.sectionId && !i.isBgm);
    const idx = siblings.findIndex((s) => s.key === item.key);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= siblings.length) return;
    const reordered = [...siblings];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setDraft((prev) => {
      const nextOverrides = { ...prev.itemOverrides };
      reordered.forEach((sib, pos) => {
        nextOverrides[sib.key] = { ...(nextOverrides[sib.key] ?? {}), order: pos };
      });
      return { ...prev, itemOverrides: nextOverrides };
    });
  };

  const handleDeleteCustomItem = (id: string) => {
    setDraft((prev) => {
      const nextOverrides = { ...prev.itemOverrides };
      delete nextOverrides[id];
      return {
        ...prev,
        customItems: prev.customItems.filter((c) => c.id !== id),
        itemOverrides: nextOverrides,
      };
    });
    if (expandedKey === id) setExpandedKey(null);
  };

  const exportJson = useMemo(() => buildGithubExportPayload(draft), [draft]);

  const handleCopyGithub = async () => {
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopiedGithub(true);
      window.setTimeout(() => setCopiedGithub(false), 2200);
    } catch {
      setCopiedGithub(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseImportedCmsConfig(text, draft.pin);
      if (!result.ok) {
        setBackupStatus({ type: 'err', text: result.error });
        return;
      }
      setDraft(result.config);
      setHexInput(
        result.config.accentColor === RGB_CHROMA_THEME_VALUE
          ? 'RGB CHROMA'
          : result.config.accentColor === SPECTRUM_THEME_VALUE
          ? 'SPECTRUM'
          : result.config.accentColor
      );
      applyThemeColor(result.config.accentColor, result.config.themeSettings);
      onSaveConfig(result.config);
      appendAuditLog({
        category: 'CATALOG',
        type: 'CONFIG_IMPORTED',
        headline: 'Full Site Config Restored',
        subtitle: `Owner (Admin) • Imported ${file.name}`,
        actor: 'Owner (Admin)',
      });
      setBackupStatus({ type: 'ok', text: `Restored & applied ${file.name}` });
    } catch {
      setBackupStatus({ type: 'err', text: 'Failed to read the selected JSON file.' });
    }
  };

  const handleFactoryReset = () => {
    const fresh = createDefaultCmsConfig();
    setDraft(fresh);
    setHexInput(fresh.accentColor);
    applyThemeColor(fresh.accentColor, fresh.themeSettings);
    onResetFactory();
    setConfirmReset(false);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  };

  const { mounted, closing } = useAnimatedPresence(open, 300);

  const studioTabs = useMemo(
    () =>
      [
        { id: 'catalog', label: 'Catalog', icon: Layers },
        {
          id: 'orders',
          label: 'Orders',
          icon: ShoppingBag,
          count: pendingOrdersCount,
          highlightZero: true,
        },
        { id: 'copy', label: 'Copy', icon: Type },
        { id: 'theme', label: 'Theme', icon: Palette },
        { id: 'security', label: 'Security', icon: Lock },
        { id: 'logs', label: 'Logs', icon: Activity },
      ] as const,
    [pendingOrdersCount]
  );

  // Measure GPU sliding indicator inside the 6-tab navigation bar
  useEffect(() => {
    if (!open || !mounted) return;
    const measure = () => {
      const idx = studioTabs.findIndex((t) => t.id === activeTab);
      const el = tabButtonRefs.current[idx];
      if (!el) return;
      setTabIndicator({ x: el.offsetLeft, width: el.offsetWidth });
    };
    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
    };
  }, [open, mounted, activeTab, studioTabs]);

  if (!mounted) return null;

  const newSectionFilters = draft.sections.find((s) => s.id === newSectionId)?.filters ?? [];

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-[65] flex justify-end bg-black/85`}
      role="dialog"
      aria-modal="true"
      aria-label="Nix Network Owner Studio"
      onClick={handleClose}
    >
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      <input ref={importInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />

      <aside
        className={`${
          closing ? 'nix-drawer-slide-out' : 'nix-drawer-slide'
        } flex h-full w-full max-w-[820px] flex-col border-l border-[#18181b] bg-[#080B0A] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Executive Header */}
        <div className="sticky top-0 z-20 border-b border-[#18181b] bg-[#080B0A]/95">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#00ff88]/30 bg-[#00ff88]/10 text-[#00ff88] shrink-0">
                <ShieldCheck className="h-4 w-4" />
                <span className="nix-live-dot absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#00ff88]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                  Nix Network Owner Studio
                </h2>
                <p className="font-mono text-[10px] tracking-[0.12em] text-[#00ff88] uppercase">
                  Private Control Center • Live Storefront Sync
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveLive}
                className={`btn-tactile hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00ff88] px-4 text-xs font-bold text-black hover:bg-[#19ff96] ${
                  savedFeedback ? 'nix-save-pulse' : ''
                }`}
              >
                {savedFeedback ? (
                  <>
                    <Check className="h-3.5 w-3.5 nix-check-pop" />
                    Saved Live
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    Save &amp; Apply Live
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                disabled={refreshing}
                title="Sync fresh orders, settings, logs & bans from Firebase RTDB"
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-2.5 sm:px-3 text-xs font-semibold text-[#d4d4d8] hover:border-[#3f3f46] hover:text-white disabled:opacity-60 transition-transform will-change-transform"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{refreshFeedback ? 'Synced' : 'Refresh'}</span>
              </button>
              <button
                type="button"
                onClick={() => (onLockExit ? onLockExit() : handleClose())}
                title="Lock & Exit"
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 sm:px-3 text-xs font-bold text-red-200 hover:bg-red-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lock &amp; Exit</span>
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close Owner Studio"
                className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#a1a1aa] hover:border-[#27272a] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 6-Tab Navigation Bar with GPU-Accelerated Sliding Indicator */}
          <div className="relative flex overflow-x-auto border-t border-[#18181b] bg-black/75 px-2 sm:px-3">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-[2.5px] rounded-full bg-[#00E676] transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              style={{
                width: tabIndicator.width,
                transform: `translate3d(${tabIndicator.x}px, 0, 0)`,
              }}
            />
            {studioTabs.map((tab, index) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const count = 'count' in tab ? tab.count : undefined;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabButtonRefs.current[index] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative z-10 inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 px-3 py-3 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? 'text-[#00E676]' : 'text-[#71717a] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof count === 'number' && (
                    <span
                      className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1.5 font-mono tabular-nums text-[9.5px] font-bold ${
                        active
                          ? 'bg-[#00E676] text-black'
                          : count > 0
                          ? 'border border-[#00E676]/45 bg-[#00E676]/15 text-[#00E676]'
                          : 'border border-[#27272a] bg-[#0a0a0a] text-[#71717a]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-5">
          {/* TAB 1: CATALOG + SECTIONS MANAGER */}
          {activeTab === 'catalog' && (
            <div key="tab-catalog" className="nix-tab-panel space-y-4">
              {/* Sub-view switcher */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#18181b] bg-black p-1">
                <button
                  type="button"
                  onClick={() => setCatalogSubView('items')}
                  className={`btn-tactile rounded-lg py-2 text-xs font-bold transition-colors ${
                    catalogSubView === 'items'
                      ? 'bg-[#00ff88] text-black'
                      : 'text-[#a1a1aa] hover:text-white'
                  }`}
                >
                  Products &amp; Services ({unifiedItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogSubView('sections')}
                  className={`btn-tactile rounded-lg py-2 text-xs font-bold transition-colors ${
                    catalogSubView === 'sections'
                      ? 'bg-[#00ff88] text-black'
                      : 'text-[#a1a1aa] hover:text-white'
                  }`}
                >
                  Sections &amp; Filter Pills ({draft.sections.length})
                </button>
              </div>

              {catalogSubView === 'sections' ? (
                <StudioSectionsManager
                  sections={draft.sections}
                  siteCopy={draft.siteCopy}
                  onChangeSections={(next) => setDraft((prev) => ({ ...prev, sections: next }))}
                  onChangeCopy={updateSiteCopy}
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search services, Dark Trap, ₹99 packs, drops..."
                        className="h-10 w-full rounded-xl border border-[#18181b] bg-black pl-9 pr-3 text-xs text-white placeholder-[#52525b] focus:border-[#00ff88]/60 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddingItem((v) => !v)}
                      className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00ff88]/40 bg-[#00ff88]/10 px-4 text-xs font-bold text-[#00ff88] hover:bg-[#00ff88] hover:text-black shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add New Item</span>
                    </button>
                  </div>

                  {/* Dynamic Section Filters */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: 'All' },
                      ...draft.sections.map((s) => ({ id: s.id, label: s.label })),
                      { id: 'bgm', label: 'Beats' },
                      { id: 'drops', label: 'Free Drops' },
                    ].map((f) => {
                      const active = sectionFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSectionFilter(f.id)}
                          className={`btn-tactile rounded-full border px-3 py-1 text-[11px] font-medium ${
                            active
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-black text-[#a1a1aa] hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>

                  {uploadError && (
                    <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                      {uploadError}
                    </p>
                  )}

                  {/* Create New Item Form */}
                  {addingItem && (
                    <div className="nix-accordion-in rounded-2xl border border-[#00ff88]/35 bg-black p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#00ff88]">
                          Create New Storefront Item
                        </h3>
                        <button
                          type="button"
                          onClick={() => setAddingItem(false)}
                          className="text-[#71717a] hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Assigned Main Section</label>
                          <select
                            value={newSectionId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setNewSectionId(nextId);
                              const sec = draft.sections.find((s) => s.id === nextId);
                              setNewCategory(sec?.filters[0]?.value ?? '');
                            }}
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          >
                            {draft.sections.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                            <option value="drops">Community Free Drops</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Sub-Category Filter Pill</label>
                          <input
                            type="text"
                            list="nix-new-cat-list"
                            value={newCategory}
                            onChange={(e) => setNewCategory(e.target.value)}
                            placeholder={newSectionFilters[0]?.value ?? 'e.g., Bundles'}
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          />
                          <datalist id="nix-new-cat-list">
                            {newSectionFilters.map((f) => (
                              <option key={f.id} value={f.value} />
                            ))}
                          </datalist>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Title / Name *</label>
                          <input
                            type="text"
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            placeholder="e.g., Creator Growth Bundle"
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Delivery Time</label>
                          <input
                            type="text"
                            value={newTurnaround}
                            onChange={(e) => setNewTurnaround(e.target.value)}
                            placeholder="e.g., 24-48 hrs or Instant"
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] text-[#a1a1aa]">Tagline / Short Description</label>
                        <textarea
                          rows={2}
                          value={newSummary}
                          onChange={(e) => setNewSummary(e.target.value)}
                          placeholder="Short pitch shown on the card..."
                          className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] text-[#a1a1aa]">
                          Deliverables / Modal Details (one per line)
                        </label>
                        <textarea
                          rows={3}
                          value={newDeliverables}
                          onChange={(e) => setNewDeliverables(e.target.value)}
                          className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Price (₹)</label>
                          <input
                            type="number"
                            min={0}
                            value={newPrice}
                            onChange={(e) => setNewPrice(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#00ff88] focus:border-[#00ff88]/60 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Original MRP (₹)</label>
                          <input
                            type="number"
                            min={0}
                            value={newMrp}
                            onChange={(e) => setNewMrp(e.target.value)}
                            placeholder="Optional"
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#a1a1aa]">Status Badge</label>
                          <select
                            value={newBadge}
                            onChange={(e) => setNewBadge(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          >
                            {BADGE_OPTIONS.map((b) => (
                              <option key={b || 'none'} value={b}>
                                {b || 'None'}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] text-[#a1a1aa]">Thumbnail / Cover Visual</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newImage}
                            onChange={(e) => setNewImage(e.target.value)}
                            placeholder="Image URL, upload, or pick a preset below"
                            className="h-9 flex-1 rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleUploadTrigger('__NEW__')}
                            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white hover:border-[#00ff88]/50"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            Upload
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_ARTWORKS.map((art) => (
                            <button
                              key={art.id}
                              type="button"
                              onClick={() => setNewImage(art.dataUrl)}
                              className="rounded-lg border border-[#18181b] bg-[#080B0A] px-2 py-1 text-[10px] text-[#a1a1aa] hover:border-[#00ff88]/50 hover:text-white"
                            >
                              {art.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d8] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newFeatured}
                            onChange={(e) => setNewFeatured(e.target.checked)}
                            className="accent-[#00ff88]"
                          />
                          Mark as Featured
                        </label>
                        <button
                          type="button"
                          onClick={handleAddNewItem}
                          disabled={!newTitle.trim()}
                          className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00ff88] px-4 text-xs font-bold text-black disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add to Catalog
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Items List */}
                  <div className="space-y-2.5">
                    {unifiedItems.map((item) => {
                      const isOpen = expandedKey === item.key;
                      const discount = getDiscountMeta(item.price, item.mrp);
                      const assignedSection = draft.sections.find((s) => s.id === item.sectionId);
                      const siblingList = unifiedItems.filter(
                        (s) => s.sectionId === item.sectionId && !s.isBgm
                      );
                      const sibIndex = siblingList.findIndex((s) => s.key === item.key);

                      return (
                        <div
                          key={item.key}
                          className={`rounded-2xl border transition-colors ${
                            isOpen
                              ? 'border-[#00ff88]/40 bg-black'
                              : 'border-[#18181b] bg-[#060807] hover:border-[#27272a]'
                          } ${item.hidden ? 'opacity-60' : ''}`}
                        >
                          <button
                            type="button"
                            onClick={() => setExpandedKey(isOpen ? null : item.key)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {item.image ? (
                                <img
                                  src={item.image}
                                  alt=""
                                  className="h-10 w-10 rounded-lg border border-[#18181b] object-cover shrink-0"
                                />
                              ) : (
                                <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#52525b] shrink-0">
                                  <ImageIcon className="h-4 w-4" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                                    {item.title}
                                  </p>
                                  {item.badge && (
                                    <span className="rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#00ff88]">
                                      {item.badge}
                                    </span>
                                  )}
                                  {item.hidden && (
                                    <span className="rounded-full border border-[#27272a] bg-black px-1.5 py-0.5 font-mono text-[9px] text-[#71717a]">
                                      HIDDEN
                                    </span>
                                  )}
                                </div>
                                <p className="font-mono text-[10px] text-[#71717a] truncate">
                                  {item.sectionLabel} • {item.category}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <div className="flex items-baseline justify-end gap-1.5">
                                  {discount.hasDiscount && item.mrp && (
                                    <span className="font-mono text-[10px] text-[#71717a] line-through">
                                      {formatInr(item.mrp)}
                                    </span>
                                  )}
                                  <span className="font-mono text-xs sm:text-sm font-bold text-[#00ff88]">
                                    {item.isRequestOnly ? 'Request' : formatInr(item.price)}
                                  </span>
                                </div>
                                {discount.hasDiscount && (
                                  <span className="font-mono text-[9px] font-semibold text-[#00ff88]">
                                    {discount.percentOff}% OFF
                                  </span>
                                )}
                              </div>
                              {isOpen ? (
                                <ChevronUp className="h-4 w-4 text-[#71717a]" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-[#71717a]" />
                              )}
                            </div>
                          </button>

                          {isOpen && (
                            <div className="nix-accordion-in border-t border-[#18181b] px-4 py-4 space-y-3.5">
                              {/* Dynamic Section & Filter Pill */}
                              {!item.isBgm && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                                      Assigned Main Section
                                    </label>
                                    <select
                                      value={item.sectionId}
                                      onChange={(e) =>
                                        updateOverride(item.key, { sectionId: e.target.value })
                                      }
                                      className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                    >
                                      {draft.sections.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.label}
                                        </option>
                                      ))}
                                      {item.sectionId === 'drops' && (
                                        <option value="drops">Community Free Drops</option>
                                      )}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                                      Sub-Category Filter Pill
                                    </label>
                                    <input
                                      type="text"
                                      list={`nix-cat-${item.key}`}
                                      value={item.category}
                                      onChange={(e) =>
                                        updateOverride(item.key, { category: e.target.value })
                                      }
                                      className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                    />
                                    <datalist id={`nix-cat-${item.key}`}>
                                      {(assignedSection?.filters ?? []).map((f) => (
                                        <option key={f.id} value={f.value} />
                                      ))}
                                    </datalist>
                                  </div>
                                </div>
                              )}

                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                                    Title / Name
                                  </label>
                                  <input
                                    type="text"
                                    value={item.title}
                                    onChange={(e) =>
                                      updateOverride(item.key, { title: e.target.value })
                                    }
                                    className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                                {!item.isBgm && (
                                  <div>
                                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                                      Delivery Time
                                    </label>
                                    <input
                                      type="text"
                                      value={item.turnaround}
                                      onChange={(e) =>
                                        updateOverride(item.key, { turnaround: e.target.value })
                                      }
                                      placeholder="e.g., 24-48 hrs or Instant"
                                      className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                    />
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="text-[11px] font-medium text-[#a1a1aa]">
                                  Tagline / Short Description
                                </label>
                                <textarea
                                  rows={2}
                                  value={item.summary}
                                  onChange={(e) =>
                                    updateOverride(item.key, { summary: e.target.value })
                                  }
                                  className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>

                              {!item.isBgm && (
                                <div>
                                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                                    Full Modal Details / Deliverables (one per line)
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={item.deliverables.join('\n')}
                                    onChange={(e) =>
                                      updateOverride(item.key, {
                                        deliverables: e.target.value.split('\n'),
                                      })
                                    }
                                    className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                              )}

                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                                    Price (₹)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.price}
                                    onChange={(e) =>
                                      updateOverride(item.key, {
                                        price: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs font-bold text-[#00ff88] focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                                    Original MRP (₹)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.mrp ?? ''}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      updateOverride(item.key, {
                                        mrp: raw === '' ? 0 : Math.max(0, Number(raw) || 0),
                                      });
                                    }}
                                    placeholder="Optional"
                                    className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#d4d4d8] focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                                {!item.isBgm && (
                                  <div className="col-span-2 sm:col-span-1">
                                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                                      Status Badge
                                    </label>
                                    <select
                                      value={item.badge}
                                      onChange={(e) =>
                                        updateOverride(item.key, { badge: e.target.value })
                                      }
                                      className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                    >
                                      {!BADGE_OPTIONS.includes(item.badge) && (
                                        <option value={item.badge}>{item.badge}</option>
                                      )}
                                      {BADGE_OPTIONS.map((b) => (
                                        <option key={b || 'none'} value={b}>
                                          {b || 'None'}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>

                              {/* Thumbnail URL, Upload & Built-in Presets */}
                              <div className="space-y-2">
                                <label className="text-[11px] font-medium text-[#a1a1aa]">
                                  Thumbnail / Cover Visual
                                </label>
                                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                                  <input
                                    type="text"
                                    value={item.image ?? ''}
                                    onChange={(e) =>
                                      updateOverride(item.key, { image: e.target.value })
                                    }
                                    placeholder="Paste image URL, upload, or select a preset"
                                    className="h-9 flex-1 min-w-[160px] rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleUploadTrigger(item.key)}
                                    className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs font-medium text-white hover:border-[#00ff88]/50 shrink-0"
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    Upload
                                  </button>
                                  {item.image && (
                                    <button
                                      type="button"
                                      onClick={() => updateOverride(item.key, { image: '' })}
                                      aria-label="Clear thumbnail"
                                      className="btn-tactile inline-flex h-9 items-center justify-center rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-xs text-[#a1a1aa] hover:border-red-500/40 hover:text-red-300"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {PRESET_ARTWORKS.map((art) => (
                                    <button
                                      key={art.id}
                                      type="button"
                                      onClick={() => updateOverride(item.key, { image: art.dataUrl })}
                                      className="rounded-lg border border-[#18181b] bg-[#080B0A] px-2 py-1 text-[10px] text-[#a1a1aa] hover:border-[#00ff88]/50 hover:text-white"
                                    >
                                      {art.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Reorder, Duplicate, Hide, Feature & Delete */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#18181b]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {!item.isBgm && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleMoveItem(item, -1)}
                                        disabled={sibIndex <= 0}
                                        aria-label="Move item up"
                                        className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleMoveItem(item, 1)}
                                        disabled={sibIndex < 0 || sibIndex >= siblingList.length - 1}
                                        aria-label="Move item down"
                                        className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDuplicateItem(item)}
                                        className="btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-[11px] font-medium text-[#d4d4d8] hover:border-[#00ff88]/50 hover:text-white"
                                      >
                                        <CopyPlus className="h-3.5 w-3.5" />
                                        Duplicate
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateOverride(item.key, { hidden: !item.hidden })
                                    }
                                    className={`btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                                      item.hidden
                                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                        : 'border-[#18181b] bg-[#080B0A] text-[#d4d4d8]'
                                    }`}
                                  >
                                    {item.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-[#00ff88]" />}
                                    {item.hidden ? 'Hidden' : 'Active'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateOverride(item.key, { featured: !item.featured })
                                    }
                                    className={`btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                                      item.featured
                                        ? 'border-[#00ff88]/50 bg-[#00ff88]/15 text-[#00ff88]'
                                        : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                                    }`}
                                  >
                                    <Star className="h-3.5 w-3.5" />
                                    Featured
                                  </button>
                                </div>

                                {item.isCustom && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCustomItem(item.key)}
                                    className="btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: COPY (COLLAPSIBLE ACCORDIONS) */}
          {activeTab === 'copy' && (
            <div key="tab-copy" className="nix-tab-panel space-y-3">
              {(
                [
                  { id: 'brand', title: 'Brand & Header', desc: 'Brand name, tagline, logo, search placeholder, and announcement bar.' },
                  { id: 'hero', title: 'Hero & Catalog Headings', desc: 'Main headline, subtitle, CTA buttons, and catalog header.' },
                  { id: 'notices', title: 'Section Sub-Notices', desc: 'Editable info banners shown beneath each main section.' },
                  { id: 'checkout', title: 'Cart, Checkout & Order Confirmation', desc: 'Drawer headings, instructions, Discord link, and confirmation copy.' },
                  { id: 'pastorders', title: 'Past Orders & Discord Client Desk', desc: 'Past Orders header text and Discord Client Desk banner above Download Receipt.' },
                  { id: 'footer', title: 'Footer & Social Links', desc: 'Bio, Discord, YouTube, Instagram, Email, and copyright.' },
                ] as { id: CopyGroupId; title: string; desc: string }[]
              ).map((group) => {
                const isOpen = openCopyGroup === group.id;
                return (
                  <div
                    key={group.id}
                    className={`rounded-2xl border transition-colors ${
                      isOpen ? 'border-[#00ff88]/35 bg-black' : 'border-[#18181b] bg-[#060807]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenCopyGroup(isOpen ? ('' as CopyGroupId) : group.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{group.title}</p>
                        <p className="text-[11px] text-[#71717a]">{group.desc}</p>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-[#00ff88] shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#71717a] shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="nix-accordion-in border-t border-[#18181b] px-4 py-4 space-y-3.5">
                        {group.id === 'brand' && (
                          <>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Brand Name</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.brandName}
                                  onChange={(e) => updateSiteCopy({ brandName: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Tagline</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.navbarTagline}
                                  onChange={(e) => updateSiteCopy({ navbarTagline: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Custom Logo URL or Upload (optional)</label>
                              <div className="mt-1 flex gap-2">
                                <input
                                  type="text"
                                  value={draft.siteCopy.logoUrl}
                                  onChange={(e) => updateSiteCopy({ logoUrl: e.target.value })}
                                  placeholder="Leave empty to use default Nix monogram"
                                  className="h-9 flex-1 rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUploadTrigger('__LOGO__')}
                                  className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-xs text-white hover:border-[#00ff88]/50"
                                >
                                  <Upload className="h-3.5 w-3.5" />
                                  Upload
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Search Placeholder</label>
                              <input
                                type="text"
                                value={draft.siteCopy.searchPlaceholder}
                                onChange={(e) => updateSiteCopy({ searchPlaceholder: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>

                            <div className="rounded-xl border border-[#18181b] bg-[#080B0A] p-3 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  Top Announcement / Notice Banner
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSiteCopy({
                                      announcementEnabled: !draft.siteCopy.announcementEnabled,
                                    })
                                  }
                                  className={`btn-tactile rounded-full border px-3 py-1 text-[10px] font-bold ${
                                    draft.siteCopy.announcementEnabled
                                      ? 'border-[#00ff88] bg-[#00ff88] text-black'
                                      : 'border-[#27272a] bg-black text-[#a1a1aa]'
                                  }`}
                                >
                                  {draft.siteCopy.announcementEnabled ? 'ON' : 'OFF'}
                                </button>
                              </div>
                              <input
                                type="text"
                                value={draft.siteCopy.announcementText}
                                onChange={(e) => updateSiteCopy({ announcementText: e.target.value })}
                                className="h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                          </>
                        )}

                        {group.id === 'hero' && (
                          <>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Hero Main Headline</label>
                              <textarea
                                rows={2}
                                value={draft.siteCopy.heroHeadline}
                                onChange={(e) => updateSiteCopy({ heroHeadline: e.target.value })}
                                className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs font-semibold text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Hero Subtitle</label>
                              <textarea
                                rows={3}
                                value={draft.siteCopy.heroSubtitle}
                                onChange={(e) => updateSiteCopy({ heroSubtitle: e.target.value })}
                                className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-[#d4d4d8] focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">
                                Hero Showcase Card Subtitle (Emerald Bar)
                              </label>
                              <input
                                type="text"
                                value={draft.siteCopy.heroCardSubtitle}
                                onChange={(e) => updateSiteCopy({ heroCardSubtitle: e.target.value })}
                                placeholder="Discord  •  Video  •  Graphics  •  Web  •  Audio"
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#00ff88] focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div className="grid gap-2.5 sm:grid-cols-3">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Store CTA</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.ctaStoreLabel}
                                  onChange={(e) => updateSiteCopy({ ctaStoreLabel: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Discord CTA</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.ctaDiscordLabel}
                                  onChange={(e) => updateSiteCopy({ ctaDiscordLabel: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Primary CTA</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.ctaServicesLabel}
                                  onChange={(e) => updateSiteCopy({ ctaServicesLabel: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-[#18181b]">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Catalog Section Heading</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.catalogHeadline}
                                  onChange={(e) => updateSiteCopy({ catalogHeadline: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Catalog Subtitle</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.catalogSubtitle}
                                  onChange={(e) => updateSiteCopy({ catalogSubtitle: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                          </>
                        )}

                        {group.id === 'notices' && (
                          <div className="space-y-3">
                            {draft.sections.map((sec) => (
                              <div key={sec.id}>
                                <label className="text-[11px] font-medium text-[#a1a1aa]">
                                  {sec.label} Sub-Notice Banner
                                </label>
                                <input
                                  type="text"
                                  value={sec.notice ?? ''}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      sections: prev.sections.map((s) =>
                                        s.id === sec.id ? { ...s, notice: e.target.value } : s
                                      ),
                                    }))
                                  }
                                  placeholder="Leave empty to hide notice banner"
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {group.id === 'checkout' && (
                          <>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Cart Drawer Title</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.cartTitle}
                                  onChange={(e) => updateSiteCopy({ cartTitle: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Checkout Button Label</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.checkoutNowLabel}
                                  onChange={(e) => updateSiteCopy({ checkoutNowLabel: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Delivery Instructions</label>
                              <textarea
                                rows={2}
                                value={draft.siteCopy.deliveryInstructions}
                                onChange={(e) => updateSiteCopy({ deliveryInstructions: e.target.value })}
                                className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-[#d4d4d8] focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Direct Discord Chat URL</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.directDiscordUrl}
                                  onChange={(e) => updateSiteCopy({ directDiscordUrl: e.target.value })}
                                  placeholder="https://discord.com/users/... or invite"
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Join Discord Server URL</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.discordInviteUrl}
                                  onChange={(e) => updateSiteCopy({ discordInviteUrl: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Post-Order YouTube Channel URL</label>
                              <input
                                type="url"
                                value={draft.siteCopy.socialYoutubeUrl}
                                onChange={(e) => updateSiteCopy({ socialYoutubeUrl: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Order Confirmed Heading</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.orderConfirmedTitle}
                                  onChange={(e) => updateSiteCopy({ orderConfirmedTitle: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Post-Order Message</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.orderConfirmedMessage}
                                  onChange={(e) => updateSiteCopy({ orderConfirmedMessage: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>

                            {/* Live Order Review & Delivery Window Timer Settings */}
                            <div className="rounded-xl border border-[#18181b] bg-black/70 p-3.5 space-y-3">
                              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#00ff88]">
                                Order Review &amp; Live Timer Settings
                              </p>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="text-[11px] text-[#a1a1aa]">Review Status Headline</label>
                                  <input
                                    type="text"
                                    value={draft.siteCopy.orderReviewTitle}
                                    onChange={(e) => updateSiteCopy({ orderReviewTitle: e.target.value })}
                                    className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] text-[#a1a1aa]">Review Status Subtext</label>
                                  <input
                                    type="text"
                                    value={draft.siteCopy.orderReviewSubtitle}
                                    onChange={(e) => updateSiteCopy({ orderReviewSubtitle: e.target.value })}
                                    className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="text-[11px] text-[#a1a1aa]">Delivery Window (Hours)</label>
                                  <div className="mt-1 flex items-center gap-1.5">
                                    {[24, 42].map((hrs) => {
                                      const active = draft.siteCopy.orderTimerHours === hrs;
                                      return (
                                        <button
                                          key={hrs}
                                          type="button"
                                          onClick={() => updateSiteCopy({ orderTimerHours: hrs })}
                                          className={`btn-tactile h-9 rounded-lg border px-3 font-mono text-xs font-semibold ${
                                            active
                                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                                          }`}
                                        >
                                          {hrs}h
                                        </button>
                                      );
                                    })}
                                    <input
                                      type="number"
                                      min={1}
                                      max={168}
                                      value={draft.siteCopy.orderTimerHours}
                                      onChange={(e) => {
                                        const val = Math.max(1, Math.min(168, Number(e.target.value) || 24));
                                        updateSiteCopy({ orderTimerHours: val });
                                      }}
                                      aria-label="Custom timer hours"
                                      className="h-9 w-20 rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-center font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                    />
                                  </div>
                                </div>

                                <div>
                                  <label className="text-[11px] text-[#a1a1aa]">Timer Display Mode</label>
                                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        { id: 'countdown', label: 'Countdown' },
                                        { id: 'elapsed', label: 'Elapsed Up' },
                                      ] as const
                                    ).map((opt) => {
                                      const active = draft.siteCopy.orderTimerMode === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => updateSiteCopy({ orderTimerMode: opt.id })}
                                          className={`btn-tactile h-9 rounded-lg border px-2.5 text-xs font-semibold ${
                                            active
                                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </>
                        )}

                        {group.id === 'pastorders' && (
                          <>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Past Orders Header Title</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.pastOrdersTitle}
                                  onChange={(e) => updateSiteCopy({ pastOrdersTitle: e.target.value })}
                                  placeholder="Past Orders"
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Past Orders Subtitle (optional)</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.pastOrdersSubtitle}
                                  onChange={(e) => updateSiteCopy({ pastOrdersSubtitle: e.target.value })}
                                  placeholder="Track order status, download receipts & access client desk."
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Discord Desk Banner Title</label>
                              <input
                                type="text"
                                value={draft.siteCopy.pastOrdersDiscordTitle}
                                onChange={(e) => updateSiteCopy({ pastOrdersDiscordTitle: e.target.value })}
                                placeholder="Nix Network Client Desk & Community"
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Discord Desk Banner Subtitle</label>
                              <textarea
                                rows={2}
                                value={draft.siteCopy.pastOrdersDiscordSubtitle}
                                onChange={(e) => updateSiteCopy({ pastOrdersDiscordSubtitle: e.target.value })}
                                placeholder="Join our official Discord server for live project updates, asset drops & priority support."
                                className="mt-1 w-full resize-none rounded-lg border border-[#18181b] bg-[#080B0A] px-3 py-2 text-xs text-[#d4d4d8] focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Join Discord CTA Label</label>
                                <input
                                  type="text"
                                  value={draft.siteCopy.pastOrdersDiscordCta}
                                  onChange={(e) => updateSiteCopy({ pastOrdersDiscordCta: e.target.value })}
                                  placeholder="Join Discord"
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Discord Server Invite URL</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.discordInviteUrl}
                                  onChange={(e) => updateSiteCopy({ discordInviteUrl: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                          </>
                        )}

                        {group.id === 'footer' && (
                          <>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Footer Brand Bio</label>
                              <input
                                type="text"
                                value={draft.siteCopy.footerBio}
                                onChange={(e) => updateSiteCopy({ footerBio: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Discord URL</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.socialDiscordUrl}
                                  onChange={(e) => updateSiteCopy({ socialDiscordUrl: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">YouTube URL</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.socialYoutubeUrl}
                                  onChange={(e) => updateSiteCopy({ socialYoutubeUrl: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Instagram URL (optional)</label>
                                <input
                                  type="url"
                                  value={draft.siteCopy.socialInstagramUrl}
                                  onChange={(e) => updateSiteCopy({ socialInstagramUrl: e.target.value })}
                                  placeholder="https://instagram.com/..."
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#a1a1aa]">Contact Email</label>
                                <input
                                  type="email"
                                  value={draft.siteCopy.socialEmail}
                                  onChange={(e) => updateSiteCopy({ socialEmail: e.target.value })}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="text-[11px] text-[#a1a1aa]">Copyright Text</label>
                              <input
                                type="text"
                                value={draft.siteCopy.copyrightText}
                                onChange={(e) => updateSiteCopy({ copyrightText: e.target.value })}
                                className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                              />
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, siteCopy: { ...DEFAULT_SITE_COPY } }))}
                className="text-xs font-medium text-[#71717a] hover:text-white"
              >
                Restore All Default Copy
              </button>
            </div>
          )}

          {/* TAB 3: THEME & LAYOUT */}
          {activeTab === 'theme' && (
            <div key="tab-theme" className="nix-tab-panel space-y-4">
              <div className="rounded-2xl border border-[#18181b] bg-black p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">Curated Studio Palettes</h3>
                    <p className="mt-0.5 text-[11px] text-[#71717a]">
                      Live preview across buttons, glows, borders, pills, and receipts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetThemeDefault}
                    className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#080B0A] px-3 text-[11px] font-semibold text-[#d4d4d8] hover:border-[#00ff88]/50 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset to Nix Emerald
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {THEME_PRESETS.map((preset) => {
                    const active = draft.accentColor.toLowerCase() === preset.hex.toLowerCase();
                    const isSpectrum = preset.hex === SPECTRUM_THEME_VALUE;
                    const isRgbChroma = preset.hex === RGB_CHROMA_THEME_VALUE;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleLiveThemePick(preset.hex)}
                        className={`btn-tactile flex items-center gap-3 rounded-xl border p-3 text-left ${
                          active
                            ? 'border-[#00ff88] bg-[#00ff88]/10'
                            : 'border-[#18181b] bg-[#080B0A] hover:border-[#27272a]'
                        }`}
                      >
                        <span
                          className={`h-9 w-9 rounded-lg border border-white/15 shrink-0 ${
                            isRgbChroma ? 'rgb-chroma-swatch' : ''
                          }`}
                          style={{
                            ...(isRgbChroma ? {} : { background: preset.gradient ?? preset.hex }),
                            boxShadow: isRgbChroma
                              ? '0 0 18px rgba(var(--accent-primary-rgb), 0.45)'
                              : isSpectrum
                              ? '0 0 18px rgba(0,229,255,0.45)'
                              : `0 0 18px ${preset.hex}55`,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{preset.name}</p>
                          <p className="font-mono text-[10px] text-[#71717a] truncate">
                            {isRgbChroma
                              ? 'RGB'
                              : isSpectrum
                              ? 'GRADIENT'
                              : preset.hex.toUpperCase()}{' '}
                            • {preset.note}
                          </p>
                        </div>
                        {active && <Check className="h-4 w-4 text-[#00ff88] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {draft.accentColor === RGB_CHROMA_THEME_VALUE && (
                  <div className="nix-accordion-in rounded-xl border border-[#00ff88]/30 bg-[#080B0A] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div>
                        <p className="text-xs font-bold text-white">RGB Cycle Speed</p>
                        <p className="text-[10.5px] text-[#71717a]">
                          GPU-composited native refresh rate spectrum flow
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="RGB Cycle Speed">
                        {(
                          [
                            { id: 'chill', label: 'Chill' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'hyper', label: 'Hyper' },
                          ] as { id: RgbCycleSpeed; label: string }[]
                        ).map((opt) => {
                          const speedActive =
                            normalizeRgbCycleSpeed(draft.themeSettings.rgbCycleSpeed) === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateThemeSettings({ rgbCycleSpeed: opt.id })}
                              className={`btn-tactile rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                                speedActive
                                  ? 'border-[#00ff88] bg-[#00ff88] text-black'
                                  : 'border-[#27272a] bg-black text-[#a1a1aa] hover:border-[#3f3f46] hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2 border-t border-[#18181b]">
                  <input
                    type="color"
                    value={
                      draft.accentColor === RGB_CHROMA_THEME_VALUE
                        ? '#ff3b5c'
                        : draft.accentColor === SPECTRUM_THEME_VALUE
                        ? '#00e5ff'
                        : isValidHexColor(draft.accentColor)
                        ? normalizeHex(draft.accentColor)
                        : '#00e676'
                    }
                    onChange={(e) => handleLiveThemePick(e.target.value)}
                    aria-label="Pick custom brand color"
                    className="h-10 w-14 cursor-pointer rounded-xl border border-[#27272a] bg-[#080B0A] p-1"
                  />
                  <input
                    type="text"
                    value={hexInput}
                    onChange={(e) => handleLiveThemePick(e.target.value)}
                    placeholder="#00e676"
                    className="h-10 flex-1 rounded-xl border border-[#18181b] bg-[#080B0A] px-3 font-mono text-sm text-white uppercase focus:border-[#00ff88]/60 focus:outline-none"
                  />
                </div>
              </div>

              {/* Surface, Borders, Badges, Typography, Radius & Density */}
              <div className="rounded-2xl border border-[#18181b] bg-black p-4 space-y-4">
                <h3 className="text-sm font-bold text-white">Surface, Typography &amp; Layout</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Background Surface Tone</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'obsidian', label: 'Obsidian' },
                          { id: 'emerald-night', label: 'Emerald' },
                          { id: 'graphite', label: 'Graphite' },
                        ] as { id: SurfaceTone; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ surfaceTone: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.surfaceTone === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Card Border Contrast</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'subtle', label: 'Subtle' },
                          { id: 'crisp', label: 'Crisp' },
                          { id: 'bold', label: 'Bold' },
                        ] as { id: BorderContrast; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ borderContrast: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.borderContrast === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Badge Color Style</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'emerald', label: 'Accent' },
                          { id: 'tinted', label: 'Bold Tint' },
                          { id: 'neutral', label: 'Monochrome' },
                        ] as { id: BadgeStyle; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ badgeStyle: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.badgeStyle === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Heading Typography</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'sans', label: 'Clean Sans' },
                          { id: 'display', label: 'Tight Display' },
                        ] as { id: FontStyle; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ fontStyle: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.fontStyle === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Card Corner Radius</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'sharp', label: 'Sharp' },
                          { id: 'rounded', label: 'Rounded' },
                          { id: 'pill', label: 'Soft Pill' },
                        ] as { id: CardRadius; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ cardRadius: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.cardRadius === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#a1a1aa] mb-2">Grid Layout Density</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'compact', label: 'Compact' },
                          { id: 'balanced', label: 'Balanced' },
                          { id: 'spacious', label: 'Spacious' },
                        ] as { id: GridDensity; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateThemeSettings({ gridDensity: opt.id })}
                          className={`rounded-lg border py-2 text-[11px] font-semibold ${
                            draft.themeSettings.gridDensity === opt.id
                              ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                              : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SECURITY, BACKUP & RESET */}
          {activeTab === 'security' && (
            <div key="tab-security" className="nix-tab-panel space-y-4">
              {/* Owner Credential Governance, Manager Kill-Switch & Password Rotation */}
              <SecurityGovernancePanel
                telegramBotToken={draft.telegramBotToken}
                telegramChatId={draft.telegramChatId}
              />

              {/* Live Firebase Realtime Database Endpoint & Sync Verification */}
              <div className="rounded-2xl border border-[#00E676]/30 bg-black p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#00E676]/35 bg-[#00E676]/12 text-[#00E676]">
                      <Database className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        Integrations &amp; Realtime Endpoints
                      </h3>
                      <p className="text-[10.5px] text-[#71717a]">
                        Configure Firebase Realtime Database, Telegram 2FA Bot &amp; Discord audit mirror
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00E676]/30 bg-[#00E676]/10 px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#00E676]">
                    <Wifi className="h-2.5 w-2.5" />
                    LIVE RTDB
                  </span>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                    Firebase Realtime Database Endpoint URL
                  </label>
                  <input
                    type="url"
                    value={draft.firebaseDbUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        firebaseDbUrl: e.target.value,
                      }))
                    }
                    placeholder={DEFAULT_FIREBASE_DB_URL}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                      Telegram 2FA Bot Token
                    </label>
                    <input
                      type="text"
                      value={draft.telegramBotToken ?? DEFAULT_TELEGRAM_BOT_TOKEN}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          telegramBotToken: e.target.value,
                        }))
                      }
                      placeholder={DEFAULT_TELEGRAM_BOT_TOKEN}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                      Telegram Chat ID
                    </label>
                    <input
                      type="text"
                      value={draft.telegramChatId ?? DEFAULT_TELEGRAM_CHAT_ID}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          telegramChatId: e.target.value,
                        }))
                      }
                      placeholder={DEFAULT_TELEGRAM_CHAT_ID}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#a1a1aa]">
                    Discord System-Logs Webhook URL (Optional Mirror)
                  </label>
                  <input
                    type="url"
                    value={draft.systemLogsWebhookUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        systemLogsWebhookUrl: e.target.value,
                      }))
                    }
                    placeholder="https://discord.com/api/webhooks/..."
                    className="mt-1.5 h-10 w-full rounded-xl border border-[#18181b] bg-[#080B0A] px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestFirebase}
                    disabled={testingFirebase}
                    className="btn-tactile inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#00E676] px-3.5 text-xs font-bold text-black hover:bg-[#19ff96] disabled:opacity-60"
                  >
                    {testingFirebase ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Testing…
                      </>
                    ) : (
                      <>
                        <Wifi className="h-3.5 w-3.5" />
                        Test Connection
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({
                        ...prev,
                        firebaseDbUrl: DEFAULT_FIREBASE_DB_URL,
                      }));
                      setFirebaseTestResult(null);
                    }}
                    className="btn-tactile inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#080B0A] px-3 text-xs font-medium text-[#a1a1aa] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Default URL
                  </button>
                </div>

                {firebaseTestResult && (
                  <p
                    className={`rounded-xl border px-3 py-2 text-[11.5px] font-medium ${
                      firebaseTestResult.ok
                        ? 'border-[#00E676]/30 bg-[#00E676]/[0.08] text-[#00E676]'
                        : 'border-red-500/35 bg-red-500/10 text-red-300'
                    }`}
                  >
                    {firebaseTestResult.message}
                  </p>
                )}
              </div>

              {/* One-Click Full Site Backup & Restore */}
              <div className="rounded-2xl border border-[#00ff88]/30 bg-black p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">Full Site Backup &amp; Restore</h3>
                <p className="text-xs leading-relaxed text-[#a1a1aa]">
                  Export or restore your entire storefront config (sections, filter pills, items,
                  copy, button labels, and theme settings) anytime.
                </p>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => downloadCmsConfigBackup(draft)}
                    className="btn-tactile inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#00ff88] px-3 text-xs font-bold text-black hover:bg-[#19ff96]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Config (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="btn-tactile inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080B0A] px-3 text-xs font-semibold text-white hover:border-[#00ff88]/50 hover:text-[#00ff88]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Config (.json)
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyGithub}
                    className="btn-tactile inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080B0A] px-3 text-xs font-semibold text-[#d4d4d8] hover:text-white"
                  >
                    {copiedGithub ? <Check className="h-3.5 w-3.5 text-[#00ff88]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedGithub ? 'Copied!' : 'Copy JSON'}
                  </button>
                </div>

                {backupStatus && (
                  <p
                    className={`text-xs font-medium ${
                      backupStatus.type === 'ok' ? 'text-[#00ff88]' : 'text-red-400'
                    }`}
                  >
                    {backupStatus.text}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setShowExportPreview((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#71717a] hover:text-white"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showExportPreview ? 'Hide JSON Preview' : 'Preview Backup JSON'}
                </button>
                {showExportPreview && (
                  <pre className="max-h-56 overflow-auto rounded-xl border border-[#18181b] bg-[#080B0A] p-3 font-mono text-[10px] leading-relaxed text-[#a1a1aa]">
                    {exportJson}
                  </pre>
                )}
              </div>

              {/* Blocked Users & Anti-Spam Ban Manager */}
              <BlockedUsersManager />

              {/* Factory Reset */}
              <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">Reset to Factory Defaults</h3>
                <p className="text-xs text-[#a1a1aa]">
                  Restores default sections, filter pills, items, copy, and theme styling.
                  Export a JSON backup first if you want to keep your edits.
                </p>

                {confirmReset ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleFactoryReset}
                      className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/50 bg-red-500/20 px-4 text-xs font-bold text-red-200 hover:bg-red-500/30"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Confirm Full Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="btn-tactile h-9 rounded-lg border border-[#18181b] bg-black px-3 text-xs text-[#a1a1aa] hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/30 bg-black px-4 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset to Factory Defaults
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: HIGH-VOLUME ORDERS DESK */}
          {activeTab === 'orders' && (
            <div key="tab-orders" className="nix-tab-panel">
              <OrdersCommandTab onPendingCountChange={setPendingOrdersCount} />
            </div>
          )}

          {/* TAB 6: BRAND SYSTEM LOGS */}
          {activeTab === 'logs' && (
            <div key="tab-logs" className="nix-tab-panel">
              <ActivityLogsTab logs={auditLogs} />
            </div>
          )}
        </div>

        {/* Sticky Live Footer */}
        <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[#18181b] bg-[#080B0A]/95 px-4 py-3 sm:px-6">
          <span className="font-mono text-[11px] text-[#71717a] truncate">
            {draft.customItems.length} custom • {Object.keys(draft.itemOverrides).length} edited •{' '}
            {draft.sections.length} sections
          </span>
          <button
            type="button"
            onClick={handleSaveLive}
            className={`btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#00ff88] px-5 text-xs font-bold text-black hover:bg-[#19ff96] ${
              savedFeedback ? 'nix-save-pulse' : ''
            }`}
          >
            {savedFeedback ? (
              <>
                <Check className="h-3.5 w-3.5 nix-check-pop" />
                Applied Live
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Save &amp; Apply Live
              </>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}
