import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  AudioWaveform,
  Check,
  Clock,
  Eye,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Mail,
  Music2,
  Package,
  Palette,
  Search,
  Send,
  Server,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Type,
  Video,
  Globe,
  FileText,
  TrendingUp,
  Cpu,
  SlidersHorizontal,
  Gift,
  Zap,
  Code2,
  Ticket,
} from 'lucide-react';
import {
  BGM_MOODS,
  CONTACT_EMAIL,
  OFFICIAL_DISCORD_INVITE,
  SERVICE_CATEGORIES,
  STORE_CATEGORIES,
  YOUTUBE_CHANNEL_URL,
  formatInr,
  type CatalogItem,
  type HubId,
  type ServiceCategory,
  type StoreCategory,
} from './data/catalog';
import { Navbar } from './components/Navbar';
import { BrandLockup, BrandMark } from './components/BrandMark';
import { DiscordIcon, YouTubeIcon } from './components/SocialIcons';
import { SpotlightCard } from './components/SpotlightCard';
import { SearchModal } from './components/SearchModal';
import { CartDrawer, type CartEntry } from './components/CartDrawer';
import { CartActionControl } from './components/CartActionControl';
import {
  PAST_ORDERS_STORAGE_KEY,
  PastOrdersDrawer,
  getPastOrderKey,
  type PastOrder,
} from './components/PastOrdersDrawer';
import { StoreDetailModal } from './components/StoreDetailModal';
import { BgmPreviewStudio } from './components/BgmPreviewStudio';
import { OwnerPinModal } from './components/OwnerPinModal';
import { OwnerStudioDrawer, type StudioTab } from './components/OwnerStudioDrawer';
import { QuickOrderDeskOverlay, type DeskIntent } from './components/QuickOrderDeskOverlay';
import { ManagerLoginModal } from './components/ManagerLoginModal';
import { ManagerDeskView } from './components/ManagerDeskView';
import {
  applyThemeColor,
  getDiscountMeta,
  getGridDensityClass,
  loadCmsConfig,
  resetCmsConfig,
  resolveCatalogWithCms,
  saveCmsConfig,
  type StudioCmsConfig,
} from './utils/studioCms';
import {
  PAST_ORDERS_UPDATED_EVENT,
  appendAuditLog,
  diffCmsConfigs,
} from './utils/auditLogs';
import {
  ORDER_DECISION_EVENT,
  clearPendingClientPopup,
  type OrderDecisionEventPayload,
} from './utils/orderTracking';
import {
  fetchSecuritySettingsFromFirebase,
  hasSeenOrderAlert,
  markOrderAlertSeen,
  subscribeCustomerOrdersLive,
  syncRemoteFirebaseRecordToLocalOrders,
} from './utils/firebaseSync';
import {
  clearManagerSession,
  evaluateManagerSessionValidity,
  readManagerSession,
} from './utils/securityAuth';
import { pushThemeToFirebase, subscribeThemeLive } from './utils/themeSync';
import { OrderDecisionModal } from './components/OrderDecisionModal';
import { resolveStudioIcon } from './components/StudioIconRegistry';
import { useDebouncedValue } from './utils/useDebouncedValue';

const CART_STORAGE_KEY = 'nix_network_cart_v1';

const SERVICE_ICON_MAP: Record<string, typeof Server> = {
  '₹99 Starter Packs': Zap,
  'Discord Setup': Server,
  'Video Editing': Video,
  'Thumbnails & GFX': Palette,
  Websites: Globe,
  'Script Writing': FileText,
  'YT & Insta Setup': TrendingUp,
  'Custom AI Music': Music2,
};

const DROP_ICON_MAP: Record<string, typeof Gift> = {
  'drop-font-overlay': Type,
  'drop-discord-templates': Code2,
  'drop-weekly-giveaway': Ticket,
};

const TOOL_ICON_MAP: Record<string, typeof Smartphone> = {
  'tool-video-mobile': Video,
  'tool-gfx-studio': Palette,
  'tool-audio-suite': Music2,
  'tool-gaming-configs': Cpu,
};

export default function App() {
  const [activeHub, setActiveHub] = useState<string>('services');
  const [sectionFilters, setSectionFilters] = useState<Record<string, string>>({});
  const [inlineQuery, setInlineQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartInitialTab, setCartInitialTab] = useState<'cart' | 'orders'>('cart');
  const [decisionEvent, setDecisionEvent] = useState<OrderDecisionEventPayload | null>(null);
  const [previewItem, setPreviewItem] = useState<CatalogItem | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [cart, setCart] = useState<CartEntry[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((entry: CartEntry) => {
            if (entry?.item?.id?.startsWith('srv-bgm-custom-')) {
              const moodId = entry.item.id.replace('srv-bgm-custom-', '');
              const matchedMood = BGM_MOODS.find((mood) => mood.id === moodId);
              if (matchedMood) {
                return {
                  ...entry,
                  item: {
                    ...entry.item,
                    price: matchedMood.price,
                    priceLabel: formatInr(matchedMood.price),
                  },
                };
              }
            }
            return entry;
          });
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [pastOrders, setPastOrders] = useState<PastOrder[]>(() => {
    try {
      const saved = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [cmsConfig, setCmsConfig] = useState<StudioCmsConfig>(() => loadCmsConfig());
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [ownerPinNotice, setOwnerPinNotice] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioInitialTab, setStudioInitialTab] = useState<StudioTab | undefined>(undefined);
  const [managerLoginOpen, setManagerLoginOpen] = useState(false);
  const [managerDeskOpen, setManagerDeskOpen] = useState(false);
  const [managerSessionVersion, setManagerSessionVersion] = useState(1);
  const [managerNotice, setManagerNotice] = useState<string | null>(null);
  const [deskOrderRef, setDeskOrderRef] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const val = params.get('deskOrder')?.trim() ?? '';
      return val || null;
    } catch {
      return null;
    }
  });
  const [deskIntent] = useState<DeskIntent>(() => {
    if (typeof window === 'undefined') return 'manage';
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('intent')?.trim().toLowerCase();
      if (raw === 'claim' || raw === 'reject' || raw === 'manage') return raw;
      return 'manage';
    } catch {
      return 'manage';
    }
  });
  const brandTapTimestampsRef = useRef<number[]>([]);
  const footerTapTimestampsRef = useRef<number[]>([]);

  const clearDeskQueryParams = () => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('deskOrder');
      url.searchParams.delete('intent');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history replace errors
    }
  };

  const clearStaffQueryParam = () => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('staff')) {
        url.searchParams.delete('staff');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore history replace errors
    }
  };

  // Detect ?staff=desk query parameter for isolated Manager Order Desk access
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('staff')?.trim().toLowerCase() !== 'desk') return;
      const existing = readManagerSession();
      if (!existing) {
        setManagerNotice(null);
        setManagerLoginOpen(true);
        return;
      }
      void fetchSecuritySettingsFromFirebase().then((settings) => {
        const verdict = evaluateManagerSessionValidity(settings, existing.version);
        if (verdict.valid) {
          setManagerSessionVersion(existing.version);
          setManagerDeskOpen(true);
        } else {
          clearManagerSession();
          setManagerNotice(verdict.reason || 'Manager access has been disabled by the Owner.');
          setManagerLoginOpen(true);
        }
      });
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  const hubsSectionRef = useRef<HTMLElement | null>(null);
  const hubTabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState({ x: 0, width: 0 });
  const toastTimerRef = useRef<number | null>(null);

  const liveCatalog = useMemo(() => resolveCatalogWithCms(cmsConfig), [cmsConfig]);

  const hubTabs = useMemo(
    () =>
      liveCatalog.visibleSections.map((sec) => ({
        id: sec.id,
        label: sec.label,
        icon: sec.icon,
        notice: sec.notice,
        filters: sec.filters.filter((f) => !f.hidden),
        count: (liveCatalog.visibleBySectionId[sec.id] ?? []).length,
      })),
    [liveCatalog.visibleSections, liveCatalog.visibleBySectionId]
  );

  const activeSectionObj = useMemo(
    () => hubTabs.find((t) => t.id === activeHub) ?? hubTabs[0],
    [hubTabs, activeHub]
  );

  // Keep activeHub valid if an owner hides/deletes the active section
  useEffect(() => {
    if (hubTabs.length > 0 && !hubTabs.some((t) => t.id === activeHub)) {
      setActiveHub(hubTabs[0].id);
    }
  }, [hubTabs, activeHub]);

  // Apply live theme palette & styling settings on mount and whenever changed
  useEffect(() => {
    applyThemeColor(cmsConfig.accentColor, cmsConfig.themeSettings);
  }, [cmsConfig.accentColor, cmsConfig.themeSettings]);

  // Live-sync saved storefront theme (including RGB Chroma Cycle & speed) from Firebase settings
  useEffect(() => {
    if (studioOpen) return;
    return subscribeThemeLive((remote) => {
      setCmsConfig((prev) => {
        const prevSpeed = prev.themeSettings.rgbCycleSpeed ?? 'normal';
        const nextSpeed = remote.themeSettings.rgbCycleSpeed ?? 'normal';
        const unchanged =
          prev.accentColor === remote.accentColor &&
          prevSpeed === nextSpeed &&
          prev.themeSettings.surfaceTone === remote.themeSettings.surfaceTone &&
          prev.themeSettings.borderContrast === remote.themeSettings.borderContrast &&
          prev.themeSettings.badgeStyle === remote.themeSettings.badgeStyle &&
          prev.themeSettings.fontStyle === remote.themeSettings.fontStyle &&
          prev.themeSettings.cardRadius === remote.themeSettings.cardRadius &&
          prev.themeSettings.gridDensity === remote.themeSettings.gridDensity;
        if (unchanged) return prev;
        const merged: StudioCmsConfig = {
          ...prev,
          accentColor: remote.accentColor,
          themeSettings: {
            ...prev.themeSettings,
            ...remote.themeSettings,
          },
        };
        saveCmsConfig(merged);
        return merged;
      });
    }, cmsConfig.firebaseDbUrl);
  }, [studioOpen, cmsConfig.firebaseDbUrl]);

  // Silent zero-hint secret trigger: 10 taps on the brand block within 4 seconds
  const handleSecretBrandTap = () => {
    const now = performance.now();
    const recent = brandTapTimestampsRef.current.filter((t) => now - t <= 4000);
    recent.push(now);
    if (recent.length >= 10) {
      brandTapTimestampsRef.current = [];
      setOwnerPinNotice(null);
      setPinModalOpen(true);
      return;
    }
    brandTapTimestampsRef.current = recent;
  };

  // Separate silent trigger for Manager Order Desk: 5 taps on footer brand text within 3 seconds
  const handleSecretFooterTap = () => {
    const now = performance.now();
    const recent = footerTapTimestampsRef.current.filter((t) => now - t <= 3000);
    recent.push(now);
    if (recent.length >= 5) {
      footerTapTimestampsRef.current = [];
      setManagerNotice(null);
      setManagerLoginOpen(true);
      return;
    }
    footerTapTimestampsRef.current = recent;
  };

  const syncCartWithCatalog = (resolved: ReturnType<typeof resolveCatalogWithCms>) => {
    const byId = new Map<string, CatalogItem>();
    for (const item of resolved.allVisibleCatalog) {
      byId.set(item.id, item);
    }
    setCart((prev) =>
      prev.map((entry) => {
        if (entry.item.id.startsWith('srv-bgm-custom-')) {
          const moodId = entry.item.id.replace('srv-bgm-custom-', '');
          const mood = resolved.allBgmMoods.find((m) => m.id === moodId);
          if (mood) {
            return {
              ...entry,
              item: {
                ...entry.item,
                title: `Custom ${mood.label} BGM Track`,
                price: mood.price,
                priceLabel: formatInr(mood.price),
                mrp: mood.mrp,
                image: mood.image,
              },
            };
          }
        }
        const matched = byId.get(entry.item.id);
        if (matched) {
          return { ...entry, item: matched };
        }
        return entry;
      })
    );
  };

  const handleSaveCmsConfig = (next: StudioCmsConfig) => {
    const changes = diffCmsConfigs(cmsConfig, next);
    saveCmsConfig(next);
    setCmsConfig(next);
    applyThemeColor(next.accentColor, next.themeSettings);
    void pushThemeToFirebase(next.accentColor, next.themeSettings, next.firebaseDbUrl);
    syncCartWithCatalog(resolveCatalogWithCms(next));
    for (const change of changes) {
      appendAuditLog(change);
    }
  };

  const handleResetCmsConfig = () => {
    const prevCustomCount = cmsConfig.customItems.length;
    const prevOverrideCount = Object.keys(cmsConfig.itemOverrides).length;
    const fresh = resetCmsConfig();
    setCmsConfig(fresh);
    applyThemeColor(fresh.accentColor, fresh.themeSettings);
    void pushThemeToFirebase(fresh.accentColor, fresh.themeSettings, fresh.firebaseDbUrl);
    syncCartWithCatalog(resolveCatalogWithCms(fresh));
    appendAuditLog({
      category: 'CATALOG',
      type: 'FACTORY_RESET',
      headline: 'Storefront Factory Reset',
      subtitle: `Owner (Admin) • Cleared ${prevOverrideCount} edits & ${prevCustomCount} custom items`,
      actor: 'Owner (Admin)',
      severity: 'warning',
      diffs: [
        {
          field: 'Catalog Overrides',
          before: `${prevOverrideCount} edited`,
          after: '0 (Default)',
        },
        {
          field: 'Custom Items',
          before: `${prevCustomCount} custom`,
          after: '0 (Default)',
        },
        {
          field: 'Theme Accent',
          before: cmsConfig.accentColor.toUpperCase(),
          after: '#00FF88',
        },
      ],
    });
  };

  // Persist cart
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart]);

  // Persist past orders history
  useEffect(() => {
    try {
      localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(pastOrders));
    } catch {
      // Ignore storage quota issues
    }
  }, [pastOrders]);

  // Sync live status changes made from Owner Studio Logs tab or another tab + trigger 4.5s client pop-outs
  useEffect(() => {
    const checkPendingFromOrders = (ordersList: PastOrder[]) => {
      const match = ordersList.find((o) => {
        const decision = o.tracking?.pendingClientPopup;
        return decision && !hasSeenOrderAlert(o.orderRef, decision);
      });
      if (!match || !match.tracking?.pendingClientPopup) return;
      const decision = match.tracking.pendingClientPopup;
      markOrderAlertSeen(match.orderRef, decision);
      clearPendingClientPopup(match.orderRef, match.orderId);
      setDecisionEvent({
        orderRef: match.orderRef,
        orderId: match.orderId,
        clientName: match.clientName,
        decision,
        rejection: match.tracking.rejection,
        estimatedTotal: match.estimatedTotal,
        itemCount:
          match.itemCount ??
          match.items.reduce((s, it) => s + Math.max(1, it.quantity || 1), 0),
        timestampIso: new Date().toISOString(),
      });
    };

    const reloadOrders = (checkCrossTabPopup = false) => {
      try {
        const saved = localStorage.getItem(PAST_ORDERS_STORAGE_KEY);
        if (!saved) {
          setPastOrders([]);
          return;
        }
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setPastOrders(parsed);
          if (checkCrossTabPopup) checkPendingFromOrders(parsed);
        }
      } catch {
        // Ignore storage read errors
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === PAST_ORDERS_STORAGE_KEY) reloadOrders(true);
    };

    const onSameTabDecision = (e: Event) => {
      const detail = (e as CustomEvent<OrderDecisionEventPayload>).detail;
      if (!detail) return;
      markOrderAlertSeen(detail.orderRef, detail.decision);
      clearPendingClientPopup(detail.orderRef, detail.orderId);
      setDecisionEvent(detail);
    };

    const onLocalUpdated = () => reloadOrders(false);

    window.addEventListener(PAST_ORDERS_UPDATED_EVENT, onLocalUpdated);
    window.addEventListener('storage', onStorage);
    window.addEventListener(ORDER_DECISION_EVENT, onSameTabDecision);

    // Surface any unacknowledged decision created before reload
    checkPendingFromOrders(pastOrders);

    return () => {
      window.removeEventListener(PAST_ORDERS_UPDATED_EVENT, onLocalUpdated);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(ORDER_DECISION_EVENT, onSameTabDecision);
    };
  }, []);

  // Real-time Firebase RTDB stream (EventSource + 3s poll fallback) for client's tracked orders across devices
  const trackedOrderRefsKey = useMemo(
    () =>
      pastOrders
        .slice(0, 12)
        .map((o) => o.orderRef.trim())
        .filter(Boolean)
        .join('|'),
    [pastOrders]
  );

  useEffect(() => {
    if (!trackedOrderRefsKey) return;
    const refs = trackedOrderRefsKey.split('|').filter(Boolean);
    return subscribeCustomerOrdersLive(refs, syncRemoteFirebaseRecordToLocalOrders);
  }, [trackedOrderRefsKey, cmsConfig.firebaseDbUrl]);

  // Global Ctrl+K / Cmd+K search shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Measure sliding hub tab indicator (GPU transform only)
  useEffect(() => {
    const updateIndicator = () => {
      const activeIndex = hubTabs.findIndex((tab) => tab.id === activeHub);
      const button = hubTabRefs.current[activeIndex];
      if (!button) return;
      setIndicator({
        x: button.offsetLeft,
        width: button.offsetWidth,
      });
    };

    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [activeHub, hubTabs]);

  // Smooth scroll reveals via IntersectionObserver
  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>('.reveal');
    if (typeof IntersectionObserver === 'undefined') {
      elements.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activeHub]);

  const showToast = (message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  const handleAddToCart = (item: CatalogItem) => {
    setCart((prev) => {
      const existing = prev.find((entry) => entry.item.id === item.id);
      if (existing) {
        return prev.map((entry) =>
          entry.item.id === item.id
            ? { ...entry, quantity: entry.quantity + 1 }
            : entry
        );
      }
      return [...prev, { item, quantity: 1 }];
    });

    showToast(
      item.isRequestOnly
        ? `Added link request: ${item.title}`
        : item.isFree
        ? `Claimed free pack: ${item.title}`
        : `Added to cart: ${item.title}`
    );
  };

  const handleUpdateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.item.id === itemId
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setCart((prev) => prev.filter((entry) => entry.item.id !== itemId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handleOrderSubmitted = (order: PastOrder) => {
    setPastOrders((prev) => [order, ...prev]);
    const isFreeClaim =
      order.estimatedTotal.toUpperCase().includes('FREE') ||
      order.estimatedTotal === '₹0';
    appendAuditLog({
      category: 'ORDER',
      type: 'ORDER_CREATED',
      headline: `${isFreeClaim ? 'Free Drop Claimed' : 'New Order Placed'} • ${order.orderRef}`,
      subtitle: `Client: ${order.clientName} (${order.discordHandle}) • Total: ${order.estimatedTotal}`,
      actor: order.clientName,
      orderStatus: order.lifecycle ?? 'Order Placed',
      tracking: order.tracking,
      order: {
        orderRef: order.orderRef,
        orderId: order.orderId,
        clientName: order.clientName,
        discordHandle: order.discordHandle,
        contact: order.contact ?? 'Not provided',
        totalLabel: order.estimatedTotal,
        budgetLabel: order.yourBudget ?? 'Matches Estimate',
        notes: order.notes ?? '',
        channels: ['Discord', 'Telegram', 'Gmail'],
        items: order.items.map((item) => ({
          title: item.title,
          category: item.category,
          quantity: item.quantity,
          amountLabel: item.amountLabel,
        })),
      },
    });
  };

  const handleClearPastOrders = () => {
    setPastOrders([]);
    try {
      localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify([]));
    } catch {
      // Ignore storage errors
    }
    showToast('All past orders cleared');
  };

  const handleDeletePastOrder = (orderKey: string) => {
    setPastOrders((prev) => {
      const next = prev.filter((order, idx) => getPastOrderKey(order, idx) !== orderKey);
      try {
        localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    showToast('Order removed from history');
  };

  const handleDeleteSelectedPastOrders = (orderKeys: string[]) => {
    const keySet = new Set(orderKeys);
    setPastOrders((prev) => {
      const next = prev.filter((order, idx) => !keySet.has(getPastOrderKey(order, idx)));
      try {
        localStorage.setItem(PAST_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    showToast(`Deleted ${orderKeys.length} selected ${orderKeys.length === 1 ? 'order' : 'orders'}`);
  };

  const handleReOrder = (order: PastOrder) => {
    const pool: CatalogItem[] = [
      ...liveCatalog.allItems,
      ...liveCatalog.allCommunityDrops,
    ];
    const itemsToAdd: { item: CatalogItem; quantity: number }[] = [];

    for (const line of order.items) {
      const matched =
        (line.itemId && pool.find((p) => p.id === line.itemId)) ||
        pool.find((p) => p.title.toLowerCase() === line.title.toLowerCase());

      if (matched) {
        itemsToAdd.push({ item: matched, quantity: Math.max(1, line.quantity || 1) });
      } else {
        const numericTotal = Number(line.amountLabel.replace(/[^\d.]/g, '')) || 0;
        const qty = Math.max(1, line.quantity || 1);
        const unitPrice = Math.round(numericTotal / qty);
        const isFreeDrop = line.amountLabel.toUpperCase().includes('FREE DROP');
        const isRequest = line.amountLabel.toLowerCase().includes('request');
        const fallbackItem: CatalogItem = {
          id: line.itemId || `reorder-${line.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          hub: 'services',
          category: line.category || 'Custom Order',
          title: line.title,
          summary: `Re-ordered from ${order.orderRef}`,
          deliverables: ['Restored from Past Orders history'],
          price: unitPrice,
          priceLabel: isRequest
            ? 'Free Request'
            : unitPrice === 0
            ? isFreeDrop
              ? '₹0'
              : 'FREE'
            : formatInr(unitPrice),
          isFree: unitPrice === 0,
          isFreeDrop,
          isRequestOnly: isRequest,
        };
        itemsToAdd.push({ item: fallbackItem, quantity: qty });
      }
    }

    if (itemsToAdd.length === 0) return;

    setCart((prev) => {
      let next = [...prev];
      for (const { item, quantity } of itemsToAdd) {
        const existingIdx = next.findIndex((entry) => entry.item.id === item.id);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: next[existingIdx].quantity + quantity,
          };
        } else {
          next = [...next, { item, quantity }];
        }
      }
      return next;
    });

    setOrdersOpen(false);
    setCartInitialTab('cart');
    setCartOpen(true);
    showToast(`Added items from ${order.orderRef} to cart`);
  };

  const activeFilterValue = sectionFilters[activeHub] ?? 'ALL';

  const scrollToHub = (hub: string, category?: string) => {
    setActiveHub(hub);
    setInlineQuery('');

    if (category) {
      setSectionFilters((prev) => ({ ...prev, [hub]: category }));
    }

    requestAnimationFrame(() => {
      hubsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const scrollToBgm = () => {
    const el = document.getElementById('custom-bgm');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const debouncedInlineQuery = useDebouncedValue(inlineQuery, 90);

  const getFilteredSectionItems = useCallback(
    (secId: string) => {
      const q = debouncedInlineQuery.trim().toLowerCase();
      const list = liveCatalog.visibleBySectionId[secId] ?? [];
      const filterVal = sectionFilters[secId] ?? 'ALL';
      return list.filter((item) => {
        const catMatch = filterVal === 'ALL' || item.category === filterVal;
        if (!catMatch) return false;
        if (!q) return true;
        return `${item.title} ${item.category} ${item.summary} ${item.deliverables.join(' ')}`
          .toLowerCase()
          .includes(q);
      });
    },
    [liveCatalog.visibleBySectionId, sectionFilters, debouncedInlineQuery]
  );

  const filteredServices = useMemo(
    () => getFilteredSectionItems('services'),
    [getFilteredSectionItems]
  );

  const filteredStore = useMemo(
    () => getFilteredSectionItems('store'),
    [getFilteredSectionItems]
  );

  const filteredTools = useMemo(
    () => getFilteredSectionItems('tools'),
    [getFilteredSectionItems]
  );

  const filteredCustomSection = useMemo(
    () => getFilteredSectionItems(activeHub),
    [getFilteredSectionItems, activeHub]
  );

  const gridDensityClass = getGridDensityClass(cmsConfig.themeSettings.gridDensity);

  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of cart) {
      map[entry.item.id] = entry.quantity;
    }
    return map;
  }, [cart]);

  const handleImageError = (id: string) => {
    setBrokenImages((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      {cmsConfig.siteCopy.announcementEnabled &&
        cmsConfig.siteCopy.announcementText.trim() && (
          <div className="border-b border-[#00ff88]/25 bg-[#00ff88]/10 px-4 py-2 text-center text-[11px] sm:text-xs font-semibold text-[#00ff88]">
            {cmsConfig.siteCopy.announcementText}
          </div>
        )}

      <Navbar
        activeHub={activeHub}
        sections={hubTabs.map((t) => ({ id: t.id, label: t.label }))}
        cartCount={cartCount}
        pastOrdersCount={pastOrders.length}
        brandName={cmsConfig.siteCopy.brandName}
        logoUrl={cmsConfig.siteCopy.logoUrl}
        tagline={cmsConfig.siteCopy.navbarTagline}
        onNavigateHub={(hub) => scrollToHub(hub)}
        onNavigateBgm={scrollToBgm}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenOrders={() => setOrdersOpen(true)}
        onOpenCart={() => {
          setCartInitialTab('cart');
          setCartOpen(true);
        }}
        onScrollTop={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onSecretBrandTap={handleSecretBrandTap}
      />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative overflow-hidden border-b border-[#18181b]">
          {/* Subtle architectural grid & ambient spotlight */}
          <div className="nix-hero-grid pointer-events-none absolute inset-0" />
          <div
            className="nix-ambient-glow nix-hero-ambient pointer-events-none absolute left-1/2 top-0 h-[520px] w-[920px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(0,255,136,0.22) 0%, rgba(16,185,129,0.08) 40%, transparent 72%)',
            }}
          />

          <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-14 sm:px-6 sm:pt-16 sm:pb-16 lg:px-8 lg:pt-20 lg:pb-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch lg:gap-12">
              {/* Left Copy Column */}
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-mono tracking-[0.18em] text-[#00ff88]">
                  {cmsConfig.siteCopy.navbarTagline}
                </p>

                <h1 className="mt-4 text-[clamp(2.25rem,4.4vw,3.85rem)] font-extrabold leading-[1.06] tracking-[-0.03em] text-white [text-wrap:balance]">
                  {cmsConfig.siteCopy.heroHeadline}
                </h1>

                <p className="mt-5 max-w-xl text-base sm:text-[17px] leading-relaxed text-[#a1a1aa]">
                  {cmsConfig.siteCopy.heroSubtitle}
                </p>

                <div className="mt-8 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Top Row Left: Browse Digital Store */}
                  <button
                    type="button"
                    onClick={() => scrollToHub('store')}
                    className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#27272a] bg-[#080B0A] px-5 text-sm font-semibold text-white hover:border-[#00ff88]/45 whitespace-nowrap"
                  >
                    <ShoppingBag className="h-4 w-4 text-[#00ff88] shrink-0" />
                    <span>{cmsConfig.siteCopy.ctaStoreLabel}</span>
                  </button>

                  {/* Top Row Right: Discord Community */}
                  <a
                    href={OFFICIAL_DISCORD_INVITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#27272a] bg-[#080B0A] px-5 text-sm font-semibold text-white hover:border-[#5865F2]/60 whitespace-nowrap"
                  >
                    <DiscordIcon className="h-4.5 w-4.5 shrink-0 text-[#5865F2]" />
                    <span>{cmsConfig.siteCopy.ctaDiscordLabel}</span>
                  </a>

                  {/* Bottom Row Full-Width: Explore Services */}
                  <button
                    type="button"
                    onClick={() => scrollToHub('services')}
                    className="btn-tactile sm:col-span-2 inline-flex h-12 w-full items-center justify-between rounded-xl bg-[#00ff88] px-6 text-sm font-bold text-black hover:bg-[#19ff96] whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <LayoutGrid className="h-4 w-4 shrink-0" />
                      <span>{cmsConfig.siteCopy.ctaServicesLabel}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Right Brand Showcase Card */}
              <div className="lg:col-span-6 flex items-stretch">
                <div className="relative flex w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#18181b] bg-black aspect-[16/11] lg:aspect-auto lg:min-h-[390px]">
                  {/* Subtle ambient radial glow behind logo */}
                  <div
                    aria-hidden="true"
                    className="nix-logo-ambient pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 46%, rgba(0,255,136,0.16) 0%, rgba(16,185,129,0.06) 32%, rgba(0,0,0,0) 68%)',
                    }}
                  />

                  <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2 sm:p-4">
                    {!brokenImages['hero-logo'] ? (
                      <img
                        src="/assets/aistudio/IMG_20261228_110901_181c281a.png"
                        alt="Nix Network — Creative • Digital • Strategy"
                        referrerPolicy="no-referrer"
                        onError={() => handleImageError('hero-logo')}
                        className="h-auto max-h-[220px] w-auto max-w-full sm:max-h-[300px] lg:max-h-[330px] scale-[1.35] object-contain mix-blend-screen select-none"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center">
                        <BrandMark size={84} />
                        <p className="mt-4 text-2xl font-extrabold tracking-tight text-white">
                          Nix Network
                        </p>
                        <p className="mt-1.5 text-[10px] font-medium tracking-[0.26em] text-[#a1a1aa]">
                          CREATIVE • DIGITAL • STRATEGY
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-[#18181b]/80 bg-[#080B0A]/95 px-5 py-3.5 text-xs text-[#d4d4d8]">
                    <span className="inline-flex items-center gap-2 font-medium text-white">
                      <span
                        aria-hidden="true"
                        className="nix-live-dot h-2 w-2 rounded-full bg-[#00ff88]"
                      />
                      <span>End-to-end creator production</span>
                    </span>
                    <span className="font-mono text-[#00ff88] whitespace-pre-wrap">
                      {cmsConfig.siteCopy.heroCardSubtitle}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2x2 (mobile) / 4x1 (desktop) Bento Stats Grid */}
            <div className="mt-10 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
              <SpotlightCard className="flex flex-col justify-between p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#00ff88]/20 bg-[#00ff88]/10 text-[#00ff88]">
                    <Layers className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4">
                  <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white leading-none">
                    {liveCatalog.services.length}
                  </p>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-snug">
                    Services &amp; ₹99 starter packs
                  </p>
                </div>
              </SpotlightCard>

              <SpotlightCard className="flex flex-col justify-between p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#00ff88]/20 bg-[#00ff88]/10 text-[#00ff88]">
                    <Package className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4">
                  <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white leading-none">
                    {liveCatalog.storeAssets.length}
                  </p>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-snug">
                    Creator asset packs &amp; free kits
                  </p>
                </div>
              </SpotlightCard>

              <SpotlightCard className="flex flex-col justify-between p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#00ff88]/20 bg-[#00ff88]/10 text-[#00ff88]">
                    <Clock className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4">
                  <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white leading-none">
                    24–48h
                  </p>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-snug">
                    Typical first-draft turnaround
                  </p>
                </div>
              </SpotlightCard>

              <SpotlightCard className="flex flex-col justify-between p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#00ff88]/20 bg-[#00ff88]/10 text-[#00ff88]">
                    <Send className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4">
                  <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#00ff88] leading-none">
                    Direct
                  </p>
                  <p className="mt-1.5 text-xs text-[#a1a1aa] leading-snug">
                    Discord webhook &amp; email checkout
                  </p>
                </div>
              </SpotlightCard>
            </div>
          </div>
        </section>

        {/* MAIN 3-SECTION MARKETPLACE & SERVICES */}
        <section
          ref={hubsSectionRef}
          id="catalog"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8"
        >
          {/* Header + Dynamic Primary Tabs */}
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                {cmsConfig.siteCopy.catalogHeadline}
              </h2>
              <p className="mt-2 max-w-xl text-sm sm:text-base text-[#a1a1aa]">
                {cmsConfig.siteCopy.catalogSubtitle}
              </p>
            </div>

            {/* Dynamic segmented bar */}
            <div
              className="relative flex w-full overflow-x-auto rounded-xl border border-[#18181b] bg-[#080808] p-1 lg:w-auto lg:min-w-[440px] shrink-0"
              role="tablist"
              aria-label="Catalog sections"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-[#00ff88] transition-transform duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
                style={{
                  width: indicator.width,
                  transform: `translate3d(${indicator.x}px, 0, 0)`,
                }}
              />
              {hubTabs.map((tab, index) => {
                const isActive = activeHub === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      hubTabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setActiveHub(tab.id);
                      setInlineQuery('');
                    }}
                    className={`relative z-10 inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2.5 text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap min-w-0 ${
                      isActive
                        ? 'text-black'
                        : 'text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span
                      className={`hidden sm:inline font-mono tabular-nums text-[11px] ${
                        isActive ? 'text-black/70' : 'text-[#71717a]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Filter Pill Grid + Optional Notice Banner + Inline Search */}
          <div
            key={`filters-${activeHub}`}
            className="nix-tab-panel mt-8 flex flex-col gap-4 border-b border-[#18181b] pb-6 lg:flex-row lg:items-start lg:justify-between"
          >
            <div className="flex flex-col gap-2.5">
              {activeSectionObj && activeSectionObj.filters.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label={`${activeSectionObj.label} categories`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSectionFilters((prev) => ({ ...prev, [activeHub]: 'ALL' }))
                    }
                    className={`btn-tactile inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                      activeFilterValue === 'ALL'
                        ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                        : 'border-[#18181b] bg-[#080808] text-[#a1a1aa] hover:border-[#27272a] hover:text-white'
                    }`}
                  >
                    <LayoutGrid
                      className={`h-3.5 w-3.5 shrink-0 ${
                        activeFilterValue === 'ALL' ? 'text-[#00ff88]' : 'text-[#71717a]'
                      }`}
                    />
                    <span>All</span>
                  </button>

                  {activeSectionObj.filters.map((flt) => {
                    const active = activeFilterValue === flt.value;
                    const CatIcon = resolveStudioIcon(flt.icon);
                    return (
                      <button
                        key={flt.id}
                        type="button"
                        onClick={() =>
                          setSectionFilters((prev) => ({ ...prev, [activeHub]: flt.value }))
                        }
                        className={`btn-tactile inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                          active
                            ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                            : 'border-[#18181b] bg-[#080808] text-[#a1a1aa] hover:border-[#27272a] hover:text-white'
                        }`}
                      >
                        <CatIcon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-[#00ff88]' : 'text-[#71717a]'
                          }`}
                        />
                        <span>{flt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeSectionObj?.notice && activeSectionObj.notice.trim() && (
                <p className="flex items-center gap-2 py-1 text-xs text-[#a1a1aa]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#00ff88] shrink-0" />
                  <span>{activeSectionObj.notice}</span>
                </p>
              )}
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
              <input
                type="text"
                value={inlineQuery}
                onChange={(e) => setInlineQuery(e.target.value)}
                placeholder={cmsConfig.siteCopy.searchPlaceholder || 'Search Nix Network...'}
                aria-label={cmsConfig.siteCopy.searchPlaceholder || 'Search Nix Network'}
                className="h-10 w-full rounded-xl border border-[#18181b] bg-[#080808] pl-9 pr-3 text-xs text-white placeholder-[#71717a] focus:border-[#00ff88]/50 focus:outline-none"
              />
            </div>
          </div>

          {/* HUB A: FREELANCING SERVICES */}
          {activeHub === 'services' && (
            <div key="panel-services" className="nix-tab-panel mt-8">
              {filteredServices.length === 0 ? (
                <div className="rounded-2xl border border-[#18181b] bg-[#080808] p-12 text-center">
                  <p className="text-sm font-semibold text-white">
                    No services matched your filter
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSectionFilters((prev) => ({ ...prev, services: 'ALL' }));
                      setInlineQuery('');
                    }}
                    className="btn-tactile mt-4 rounded-lg border border-[#27272a] px-4 py-2 text-xs font-medium text-white"
                  >
                    Show All Services
                  </button>
                </div>
              ) : (
                <div className={gridDensityClass}>
                  {filteredServices.map((service, idx) => {
                    const Icon = SERVICE_ICON_MAP[service.category] ?? Sparkles;
                    const qty = cartQtyMap[service.id] ?? 0;
                    const discount = getDiscountMeta(service.price, service.mrp);

                    return (
                      <SpotlightCard
                        key={service.id}
                        style={{ '--stagger-i': idx } as CSSProperties}
                        className="nix-cv-card nix-stagger-card flex h-full flex-col overflow-hidden"
                      >
                        {service.image && !brokenImages[service.id] && (
                          <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
                            <img
                              src={service.image}
                              alt={service.title}
                              onError={() => handleImageError(service.id)}
                              className="h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080808]/80 via-transparent to-transparent" />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col p-6">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#a1a1aa]">
                              <Icon className="h-3.5 w-3.5 text-[#00ff88] shrink-0" />
                              <span>{service.category}</span>
                              {service.turnaround && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[#71717a]">
                                    {service.turnaround}
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {service.badge && (
                                <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/25 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                                  {service.badge}
                                </span>
                              )}
                              {service.featured && (
                                <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/35 bg-[#00ff88]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                                  FEATURED
                                </span>
                              )}
                            </div>
                          </div>

                          <h3 className="mt-3 text-lg font-bold tracking-tight text-white leading-snug">
                            {service.title}
                          </h3>

                          <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
                            {service.summary}
                          </p>

                          <ul className="mt-4 space-y-2 border-t border-[#18181b] pt-4 text-xs text-[#d4d4d8]">
                            {service.deliverables.map((point) => (
                              <li key={point} className="flex items-start gap-2">
                                <Check className="mt-0.5 h-3.5 w-3.5 text-[#10b981] shrink-0" />
                                <span>{point}</span>
                              </li>
                            ))}
                          </ul>

                          <div className="mt-auto pt-5">
                            <div className="border-t border-[#18181b] pt-4 flex flex-col items-center text-center gap-3">
                              <div className="flex flex-wrap items-baseline justify-center gap-2">
                                <span className="text-[11px] uppercase tracking-[0.1em] text-[#71717a]">
                                  {service.unitLabel ?? 'starting'}
                                </span>
                                {discount.hasDiscount && service.mrp && (
                                  <span className="font-mono tabular-nums text-sm text-[#71717a] line-through">
                                    {formatInr(service.mrp)}
                                  </span>
                                )}
                                <span className="font-mono tabular-nums text-2xl font-bold text-white">
                                  {service.priceLabel}
                                </span>
                              </div>
                              {discount.hasDiscount && (
                                <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                                  SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                                </span>
                              )}

                              <CartActionControl
                                quantity={qty}
                                label={cmsConfig.siteCopy.addToCartLabel || 'Add to Cart'}
                                itemTitle={service.title}
                                onAdd={() => handleAddToCart(service)}
                                onIncrement={() => handleUpdateQty(service.id, 1)}
                                onDecrement={() => handleUpdateQty(service.id, -1)}
                                onRemove={() => handleRemoveItem(service.id)}
                              />
                            </div>
                          </div>
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* HUB B: DIGITAL ASSETS STORE */}
          {activeHub === 'store' && (
            <div key="panel-store" className="nix-tab-panel mt-8">
              {filteredStore.length === 0 ? (
                <div className="rounded-2xl border border-[#18181b] bg-[#080808] p-12 text-center">
                  <p className="text-sm font-semibold text-white">
                    No digital packs matched your filter
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSectionFilters((prev) => ({ ...prev, store: 'ALL' }));
                      setInlineQuery('');
                    }}
                    className="btn-tactile mt-4 rounded-lg border border-[#27272a] px-4 py-2 text-xs font-medium text-white"
                  >
                    Show All Assets
                  </button>
                </div>
              ) : (
                <div className={gridDensityClass}>
                  {filteredStore.map((asset, idx) => {
                    const qty = cartQtyMap[asset.id] ?? 0;
                    const imgFailed = brokenImages[asset.id];

                    return (
                      <SpotlightCard
                        key={asset.id}
                        style={{ '--stagger-i': idx } as CSSProperties}
                        className="nix-cv-card nix-stagger-card flex h-full flex-col overflow-hidden"
                      >
                        {/* Pack visual */}
                        <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
                          {asset.image && !imgFailed ? (
                            <img
                              src={asset.image}
                              alt={asset.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => handleImageError(asset.id)}
                              className="h-full w-full object-cover transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#071f14] via-[#070707] to-black p-6 text-center">
                              <ShoppingBag className="h-8 w-8 text-[#00ff88]/70" />
                              <span className="mt-2 font-mono text-xs text-[#a1a1aa]">
                                {asset.formatInfo}
                              </span>
                            </div>
                          )}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080808]/85 via-transparent to-transparent" />

                          {/* Top-right subtle inspect pack trigger */}
                          <button
                            type="button"
                            onClick={() => setPreviewItem(asset)}
                            className="btn-tactile absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/85 text-[#d4d4d8] hover:border-[#00ff88]/50 hover:text-[#00ff88]"
                            aria-label={`Preview details for ${asset.title}`}
                            title="Inspect pack contents"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          {asset.badge && (
                            <span className="nix-badge-surface absolute left-3 top-3 inline-flex items-center rounded-full border border-[#00ff88]/30 bg-black/85 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#00ff88]">
                              {asset.badge}
                            </span>
                          )}

                          {asset.accentNote && (
                            <span className="absolute bottom-3 left-4 text-[11px] font-mono text-[#00ff88]">
                              {asset.accentNote}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col p-6">
                          <div className="flex items-center gap-2 text-xs text-[#a1a1aa]">
                            <span>{asset.category}</span>
                            {asset.formatInfo && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[#71717a]">
                                  {asset.formatInfo}
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="mt-2 text-lg font-bold tracking-tight text-white leading-snug">
                            {asset.title}
                          </h3>

                          <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
                            {asset.summary}
                          </p>

                          <div className="mt-auto pt-5">
                            <div className="border-t border-[#18181b] pt-4 flex flex-col items-center text-center gap-3">
                              {(() => {
                                const discount = getDiscountMeta(asset.price, asset.mrp);
                                return (
                                  <>
                                    <div className="flex flex-wrap items-baseline justify-center gap-2">
                                      <span className="text-[11px] uppercase tracking-[0.1em] text-[#71717a]">
                                        {asset.isFree ? 'unlock' : 'one-time'}
                                      </span>
                                      {discount.hasDiscount && asset.mrp && (
                                        <span className="font-mono tabular-nums text-sm text-[#71717a] line-through">
                                          {formatInr(asset.mrp)}
                                        </span>
                                      )}
                                      <span
                                        className={`font-mono tabular-nums text-2xl font-bold ${
                                          asset.isFree ? 'text-[#00ff88]' : 'text-white'
                                        }`}
                                      >
                                        {asset.priceLabel}
                                      </span>
                                    </div>
                                    {discount.hasDiscount && (
                                      <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                                        SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                                      </span>
                                    )}
                                  </>
                                );
                              })()}

                              <CartActionControl
                                quantity={qty}
                                label={
                                  asset.isFree
                                    ? 'Claim Free Pack'
                                    : cmsConfig.siteCopy.addToCartLabel || 'Add to Cart'
                                }
                                itemTitle={asset.title}
                                variant={asset.isFree ? 'free' : 'default'}
                                onAdd={() => handleAddToCart(asset)}
                                onIncrement={() => handleUpdateQty(asset.id, 1)}
                                onDecrement={() => handleUpdateQty(asset.id, -1)}
                                onRemove={() => handleRemoveItem(asset.id)}
                              />
                            </div>
                          </div>
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* HUB C: APPS, EDITING TOOLS & MODS HUB */}
          {activeHub === 'tools' && (
            <div key="panel-tools" className="nix-tab-panel mt-8 grid gap-5 md:grid-cols-2">
              {filteredTools.map((tool, idx) => {
                const Icon = TOOL_ICON_MAP[tool.id] ?? Smartphone;
                const qty = cartQtyMap[tool.id] ?? 0;
                const discount = getDiscountMeta(tool.price, tool.mrp);

                return (
                  <SpotlightCard
                    key={tool.id}
                    style={{ '--stagger-i': idx } as CSSProperties}
                    className="nix-cv-card nix-stagger-card flex h-full flex-col overflow-hidden"
                  >
                    {tool.image && !brokenImages[tool.id] && (
                      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
                        <img
                          src={tool.image}
                          alt={tool.title}
                          onError={() => handleImageError(tool.id)}
                          className="h-full w-full object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080808]/80 via-transparent to-transparent" />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-6 sm:p-7">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#18181b] bg-black text-[#00ff88] shrink-0">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="flex items-center gap-1.5">
                            {tool.badge && (
                              <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/25 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                                {tool.badge}
                              </span>
                            )}
                            {tool.featured && (
                              <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/35 bg-[#00ff88]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                                FEATURED
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs text-[#71717a] text-right">
                            {tool.versionOrMeta}
                          </span>
                        </div>
                      </div>

                      <p className="mt-4 text-xs font-medium text-[#10b981]">
                        {tool.category}
                      </p>
                      <h3 className="mt-1 text-xl font-bold tracking-tight text-white">
                        {tool.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
                        {tool.summary}
                      </p>

                      <ul className="mt-5 grid gap-2.5 border-t border-[#18181b] pt-5 sm:grid-cols-2 text-xs text-[#d4d4d8]">
                        {tool.deliverables.map((detail) => (
                          <li key={detail} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 text-[#00ff88] shrink-0" />
                            <span>{detail}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-auto pt-5">
                        <div className="border-t border-[#18181b] pt-4 flex flex-col items-center text-center gap-3">
                          <div className="flex flex-wrap items-baseline justify-center gap-2">
                            <span className="text-[11px] uppercase tracking-[0.1em] text-[#71717a]">
                              delivery
                            </span>
                            {discount.hasDiscount && tool.mrp && (
                              <span className="font-mono tabular-nums text-xs text-[#71717a] line-through">
                                {formatInr(tool.mrp)}
                              </span>
                            )}
                            <span className="font-mono text-base font-bold text-[#00ff88]">
                              {tool.price > 0
                                ? formatInr(tool.price)
                                : 'Free Request · Discord / Email'}
                            </span>
                          </div>
                          {discount.hasDiscount && (
                            <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                              SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                            </span>
                          )}

                          <CartActionControl
                            quantity={qty}
                            label={
                              tool.price > 0
                                ? cmsConfig.siteCopy.addToCartLabel || 'Add to Cart'
                                : cmsConfig.siteCopy.requestAccessLabel || 'Request Access'
                            }
                            itemTitle={tool.title}
                            variant={tool.price > 0 ? 'default' : 'request'}
                            onAdd={() => handleAddToCart(tool)}
                            onIncrement={() => handleUpdateQty(tool.id, 1)}
                            onDecrement={() => handleUpdateQty(tool.id, -1)}
                            onRemove={() => handleRemoveItem(tool.id)}
                          />
                        </div>
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          )}

          {/* DYNAMIC CUSTOM SECTIONS */}
          {activeHub !== 'services' && activeHub !== 'store' && activeHub !== 'tools' && (
            <div key={`panel-${activeHub}`} className="nix-tab-panel mt-8">
              {filteredCustomSection.length === 0 ? (
                <div className="rounded-2xl border border-[#18181b] bg-[#080808] p-12 text-center">
                  <p className="text-sm font-semibold text-white">
                    No items in this section yet
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSectionFilters((prev) => ({ ...prev, [activeHub]: 'ALL' }));
                      setInlineQuery('');
                    }}
                    className="btn-tactile mt-4 rounded-lg border border-[#27272a] px-4 py-2 text-xs font-medium text-white"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className={gridDensityClass}>
                  {filteredCustomSection.map((item, idx) => {
                    const qty = cartQtyMap[item.id] ?? 0;
                    const discount = getDiscountMeta(item.price, item.mrp);
                    return (
                      <SpotlightCard
                        key={item.id}
                        style={{ '--stagger-i': idx } as CSSProperties}
                        className="nix-cv-card nix-stagger-card flex h-full flex-col overflow-hidden"
                      >
                        {item.image && !brokenImages[item.id] && (
                          <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
                            <img
                              src={item.image}
                              alt={item.title}
                              onError={() => handleImageError(item.id)}
                              className="h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080808]/80 via-transparent to-transparent" />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col p-6">
                          <div className="flex items-start justify-between gap-2.5">
                            <span className="text-xs text-[#a1a1aa]">
                              {item.category}
                              {item.turnaround ? ` · ${item.turnaround}` : ''}
                            </span>
                            {item.badge && (
                              <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/25 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-3 text-lg font-bold tracking-tight text-white leading-snug">
                            {item.title}
                          </h3>
                          <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
                            {item.summary}
                          </p>
                          <div className="mt-auto pt-5">
                            <div className="border-t border-[#18181b] pt-4 flex flex-col items-center text-center gap-3">
                              <div className="flex flex-wrap items-baseline justify-center gap-2">
                                {discount.hasDiscount && item.mrp && (
                                  <span className="font-mono tabular-nums text-sm text-[#71717a] line-through">
                                    {formatInr(item.mrp)}
                                  </span>
                                )}
                                <span className="font-mono tabular-nums text-2xl font-bold text-white">
                                  {item.priceLabel}
                                </span>
                              </div>
                              {discount.hasDiscount && (
                                <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                                  SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                                </span>
                              )}
                              <div className="flex w-full items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem(item)}
                                  className="btn-tactile inline-flex h-10 items-center justify-center rounded-xl border border-[#27272a] bg-black px-3 text-xs font-medium text-[#d4d4d8] hover:border-[#00ff88]/50 hover:text-white"
                                >
                                  {cmsConfig.siteCopy.viewDetailsLabel || 'View Details'}
                                </button>
                                <CartActionControl
                                  quantity={qty}
                                  label={cmsConfig.siteCopy.addToCartLabel || 'Add to Cart'}
                                  itemTitle={item.title}
                                  onAdd={() => handleAddToCart(item)}
                                  onIncrement={() => handleUpdateQty(item.id, 1)}
                                  onDecrement={() => handleUpdateQty(item.id, -1)}
                                  onRemove={() => handleRemoveItem(item.id)}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* COMMUNITY VAULT • FREE DROPS & GIVEAWAYS (₹0) */}
        <section
          id="community-drops"
          className="reveal border-t border-[#18181b] bg-black"
        >
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#00ff88]">
                  <Gift className="h-3.5 w-3.5" />
                  <span>COMMUNITY VAULT • FREE DROPS</span>
                </span>
                <h2 className="mt-3.5 text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Community Drops &amp; Free Giveaways (₹0)
                </h2>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[#a1a1aa]">
                  Zero-cost creator assets, server templates, and weekly giveaway
                  passes—claim straight through checkout for an instant official
                  receipt.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center shrink-0">
                <a
                  href={OFFICIAL_DISCORD_INVITE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080808] px-4 text-xs font-semibold text-white hover:border-[#5865F2]/60 whitespace-nowrap"
                >
                  <DiscordIcon className="h-3.5 w-3.5 shrink-0 text-[#5865F2]" />
                  <span>Discord Unlock</span>
                </a>
                <a
                  href={YOUTUBE_CHANNEL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#080808] px-4 text-xs font-semibold text-white hover:border-[#FF0000]/60 whitespace-nowrap"
                >
                  <YouTubeIcon className="h-3.5 w-3.5 shrink-0 text-[#FF0000]" />
                  <span>YouTube Unlock</span>
                </a>
              </div>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {liveCatalog.communityDrops.map((drop, idx) => {
                const DropIcon = DROP_ICON_MAP[drop.id] ?? Gift;
                const qty = cartQtyMap[drop.id] ?? 0;
                const discount = getDiscountMeta(drop.price, drop.mrp);

                return (
                  <SpotlightCard
                    key={drop.id}
                    style={{ '--stagger-i': idx } as CSSProperties}
                    className="nix-cv-card nix-stagger-card flex h-full flex-col overflow-hidden"
                  >
                    {drop.image && !brokenImages[drop.id] && (
                      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
                        <img
                          src={drop.image}
                          alt={drop.title}
                          onError={() => handleImageError(drop.id)}
                          className="h-full w-full object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080808]/80 via-transparent to-transparent" />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00ff88]/20 bg-[#00ff88]/10 text-[#00ff88] shrink-0">
                          <DropIcon className="h-4.5 w-4.5" />
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {drop.badge && (
                            <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                              {drop.badge}
                            </span>
                          )}
                          {drop.featured && (
                            <span className="nix-badge-surface inline-flex items-center rounded-full border border-[#00ff88]/35 bg-[#00ff88]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#00ff88] whitespace-nowrap">
                              FEATURED
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center gap-2 text-xs text-[#a1a1aa]">
                        <span className="text-[#10b981] font-medium">
                          {drop.category}
                        </span>
                        {drop.formatInfo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#71717a]">
                              {drop.formatInfo}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="mt-1.5 text-lg font-bold tracking-tight text-white leading-snug">
                        {drop.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
                        {drop.summary}
                      </p>

                      <ul className="mt-4 space-y-2 border-t border-[#18181b] pt-4 text-xs text-[#d4d4d8]">
                        {drop.deliverables.map((point) => (
                          <li key={point} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 text-[#00ff88] shrink-0" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-auto pt-5">
                        <div className="border-t border-[#18181b] pt-4 flex flex-col items-center text-center gap-3">
                          <div className="flex flex-wrap items-baseline justify-center gap-2">
                            <span className="text-[11px] uppercase tracking-[0.1em] text-[#71717a]">
                              {drop.price === 0 ? 'free drop' : 'special'}
                            </span>
                            {discount.hasDiscount && drop.mrp && (
                              <span className="font-mono tabular-nums text-sm text-[#71717a] line-through">
                                {formatInr(drop.mrp)}
                              </span>
                            )}
                            <span className="font-mono tabular-nums text-2xl font-bold text-[#00ff88]">
                              {formatInr(drop.price)}
                            </span>
                            {drop.price === 0 && (
                              <span className="font-mono text-xs font-semibold text-[#a1a1aa]">
                                • FREE
                              </span>
                            )}
                          </div>
                          {discount.hasDiscount && (
                            <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                              SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                            </span>
                          )}

                          <CartActionControl
                            quantity={qty}
                            label={
                              drop.price === 0
                                ? 'Claim Free Drop'
                                : cmsConfig.siteCopy.addToCartLabel || 'Add to Cart'
                            }
                            itemTitle={drop.title}
                            variant={drop.price === 0 ? 'free' : 'default'}
                            onAdd={() => handleAddToCart(drop)}
                            onIncrement={() => handleUpdateQty(drop.id, 1)}
                            onDecrement={() => handleUpdateQty(drop.id, -1)}
                            onRemove={() => handleRemoveItem(drop.id)}
                          />
                        </div>
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        </section>

        {/* INTERACTIVE CUSTOM AI BGM STUDIO */}
        <div className="reveal">
          <BgmPreviewStudio
            moods={liveCatalog.bgmMoods}
            onAddToCart={handleAddToCart}
          />
        </div>

        {/* DIRECT DISCORD & ORDER WORKFLOW CTA */}
        <section className="reveal mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-[#18181b] bg-[#080808] p-7 sm:p-10 lg:p-12">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Need a custom monthly retainer or mixed creator bundle?
                </h2>
                <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#a1a1aa]">
                  Stack editing, thumbnails, Discord management, and audio inside one
                  order cart—or open a direct ticket with the Nix Network team.
                </p>
              </div>

              <div className="grid w-full max-w-lg grid-cols-2 gap-2.5 sm:gap-3 shrink-0">
                {/* Top Row Left: Join Discord (50% on all screens) */}
                <a
                  href={OFFICIAL_DISCORD_INVITE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-[#27272a] bg-black px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:border-[#5865F2]/60 whitespace-nowrap min-w-0"
                >
                  <DiscordIcon className="h-4 w-4 shrink-0 text-[#5865F2]" />
                  <span className="truncate">Join Discord</span>
                </a>

                {/* Top Row Right: Subscribe (50% on all screens) */}
                <a
                  href={YOUTUBE_CHANNEL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-[#27272a] bg-black px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:border-[#FF0000]/60 whitespace-nowrap min-w-0"
                >
                  <YouTubeIcon className="h-4 w-4 shrink-0 text-[#FF0000]" />
                  <span className="truncate">Subscribe</span>
                </a>

                {/* Bottom Row Full-Width: Open Cart Drawer */}
                <button
                  type="button"
                  onClick={() => {
                    setCartInitialTab('cart');
                    setCartOpen(true);
                  }}
                  className="btn-tactile col-span-2 inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#00ff88] px-6 text-sm font-bold text-black hover:bg-[#19ff96] whitespace-nowrap"
                >
                  <ShoppingCart className="h-4 w-4 shrink-0" />
                  <span>Open Cart Drawer</span>
                  <span className="font-mono tabular-nums text-xs font-semibold rounded bg-black/15 px-1.5 py-0.5 leading-none">
                    {cartCount}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* QUIET OLED FOOTER */}
      <footer className="border-t border-[#18181b] bg-black">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="space-y-2 max-w-xs">
            <button
              type="button"
              onClick={handleSecretFooterTap}
              aria-label="Nix Network"
              className="block text-left focus:outline-none select-none cursor-default"
            >
              <BrandLockup
                markSize={44}
                brandName={cmsConfig.siteCopy.brandName}
                logoUrl={cmsConfig.siteCopy.logoUrl}
                tagline={cmsConfig.siteCopy.navbarTagline}
                titleClassName="text-[18px]"
                taglineClassName="text-[8.5px] tracking-[0.22em]"
              />
            </button>
            {cmsConfig.siteCopy.footerBio && (
              <p className="text-xs leading-relaxed text-[#71717a]">
                {cmsConfig.siteCopy.footerBio}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-[#a1a1aa]">
            {hubTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollToHub(tab.id)}
                className="hover:text-white transition-colors"
              >
                {tab.label}
              </button>
            ))}
            <a
              href={`mailto:${cmsConfig.siteCopy.socialEmail || CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <Mail className="h-3.5 w-3.5 text-[#00ff88]" />
              <span>{cmsConfig.siteCopy.socialEmail || CONTACT_EMAIL}</span>
            </a>
            <a
              href={cmsConfig.siteCopy.socialDiscordUrl || OFFICIAL_DISCORD_INVITE}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <DiscordIcon className="h-3.5 w-3.5 text-[#5865F2]" />
              <span>Discord</span>
            </a>
            <a
              href={cmsConfig.siteCopy.socialYoutubeUrl || YOUTUBE_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <YouTubeIcon className="h-3.5 w-3.5 text-[#FF0000]" />
              <span>YouTube</span>
            </a>
            {cmsConfig.siteCopy.socialInstagramUrl && (
              <a
                href={cmsConfig.siteCopy.socialInstagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Globe className="h-3.5 w-3.5 text-[#e1306c]" />
                <span>Instagram</span>
              </a>
            )}
          </div>

          <p className="text-xs text-[#52525b]">
            {cmsConfig.siteCopy.copyrightText || `© ${new Date().getFullYear()} Nix Network`}
          </p>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <SearchModal
        open={searchOpen}
        items={liveCatalog.allVisibleCatalog}
        onClose={() => setSearchOpen(false)}
        onAddToCart={handleAddToCart}
        onJumpToHub={scrollToHub}
      />

      <OwnerPinModal
        open={pinModalOpen}
        noticeMessage={ownerPinNotice}
        onClose={() => {
          setPinModalOpen(false);
          setOwnerPinNotice(null);
        }}
        onUnlock={() => {
          setPinModalOpen(false);
          setOwnerPinNotice(null);
          setStudioInitialTab(undefined);
          setStudioOpen(true);
        }}
      />

      <OwnerStudioDrawer
        open={studioOpen}
        config={cmsConfig}
        initialTab={studioInitialTab}
        onClose={() => setStudioOpen(false)}
        onLockExit={(reason) => {
          setStudioOpen(false);
          if (reason) {
            setOwnerPinNotice(reason);
            setPinModalOpen(true);
          }
        }}
        onSaveConfig={handleSaveCmsConfig}
        onResetFactory={handleResetCmsConfig}
      />

      <ManagerLoginModal
        open={managerLoginOpen}
        noticeMessage={managerNotice}
        onClose={() => {
          setManagerLoginOpen(false);
          setManagerNotice(null);
          clearStaffQueryParam();
        }}
        onUnlock={(version) => {
          setManagerSessionVersion(version);
          setManagerLoginOpen(false);
          setManagerNotice(null);
          setManagerDeskOpen(true);
        }}
      />

      <ManagerDeskView
        open={managerDeskOpen}
        sessionVersion={managerSessionVersion}
        onLockExit={() => {
          setManagerDeskOpen(false);
          setManagerNotice(null);
          clearStaffQueryParam();
        }}
        onForceTerminate={(reason) => {
          setManagerDeskOpen(false);
          setManagerNotice(reason);
          setManagerLoginOpen(true);
        }}
      />

      <QuickOrderDeskOverlay
        orderRef={deskOrderRef}
        intent={deskIntent}
        onClose={() => {
          setDeskOrderRef(null);
          clearDeskQueryParams();
        }}
        onOpenFullOrderDesk={() => {
          setDeskOrderRef(null);
          clearDeskQueryParams();
          setStudioInitialTab('orders');
          setStudioOpen(true);
        }}
      />

      <StoreDetailModal
        item={previewItem}
        addToCartLabel={cmsConfig.siteCopy.addToCartLabel}
        onClose={() => setPreviewItem(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        entries={cart}
        orders={pastOrders}
        initialTab={cartInitialTab}
        copyOverrides={{
          cartTitle: cmsConfig.siteCopy.cartTitle,
          checkoutButtonLabel: cmsConfig.siteCopy.checkoutNowLabel,
          deliveryInstructions: cmsConfig.siteCopy.deliveryInstructions,
          discordInviteUrl: cmsConfig.siteCopy.discordInviteUrl,
          directDiscordUrl: cmsConfig.siteCopy.directDiscordUrl,
          youtubeUrl: cmsConfig.siteCopy.socialYoutubeUrl,
          emailAddress: cmsConfig.siteCopy.socialEmail,
          orderConfirmedTitle: cmsConfig.siteCopy.orderConfirmedTitle,
          orderConfirmedMessage: cmsConfig.siteCopy.orderConfirmedMessage,
          orderReviewTitle: cmsConfig.siteCopy.orderReviewTitle,
          orderReviewSubtitle: cmsConfig.siteCopy.orderReviewSubtitle,
          orderTimerHours: cmsConfig.siteCopy.orderTimerHours,
          orderTimerMode: cmsConfig.siteCopy.orderTimerMode,
        }}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemoveItem}
        onClearCart={handleClearCart}
        onOrderSubmitted={handleOrderSubmitted}
        onDeleteOrder={handleDeletePastOrder}
        onDeleteSelectedOrders={handleDeleteSelectedPastOrders}
        onClearOrders={handleClearPastOrders}
      />

      <PastOrdersDrawer
        open={ordersOpen}
        orders={pastOrders}
        copyOverrides={{
          title: cmsConfig.siteCopy.pastOrdersTitle,
          subtitle: cmsConfig.siteCopy.pastOrdersSubtitle,
          discordTitle: cmsConfig.siteCopy.pastOrdersDiscordTitle,
          discordSubtitle: cmsConfig.siteCopy.pastOrdersDiscordSubtitle,
          discordCta: cmsConfig.siteCopy.pastOrdersDiscordCta,
          discordInviteUrl: cmsConfig.siteCopy.discordInviteUrl,
          directDiscordUrl: cmsConfig.siteCopy.directDiscordUrl,
          emailAddress: cmsConfig.siteCopy.socialEmail,
          orderReviewTitle: cmsConfig.siteCopy.orderReviewTitle,
          orderReviewSubtitle: cmsConfig.siteCopy.orderReviewSubtitle,
          orderTimerHours: cmsConfig.siteCopy.orderTimerHours,
          orderTimerMode: cmsConfig.siteCopy.orderTimerMode,
        }}
        onClose={() => setOrdersOpen(false)}
        onDeleteOrder={handleDeletePastOrder}
        onDeleteSelectedOrders={handleDeleteSelectedPastOrders}
        onClearHistory={handleClearPastOrders}
        onReOrder={handleReOrder}
        onBrowseServices={() => {
          setOrdersOpen(false);
          scrollToHub('services');
        }}
      />

      <OrderDecisionModal
        decisionEvent={decisionEvent}
        onDismiss={() => setDecisionEvent(null)}
        onOpenYourOrders={() => {
          setDecisionEvent(null);
          setStudioOpen(false);
          setOrdersOpen(false);
          setCartInitialTab('orders');
          setCartOpen(true);
        }}
      />

      {/* Crisp Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 confirm-pop flex items-center gap-2 rounded-xl border border-[#00ff88]/35 bg-[#080B0A]/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl whitespace-nowrap"
        >
          <Check className="h-3.5 w-3.5 text-[#00ff88] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
