import {
  DEFAULT_THEME_SETTINGS,
  RGB_CHROMA_THEME_VALUE,
  SPECTRUM_THEME_VALUE,
  getActiveFirebaseDbUrl,
  isValidHexColor,
  normalizeHex,
  sanitizeFirebaseDbUrl,
  type RgbCycleSpeed,
  type StudioThemeSettings,
} from './studioCms';

export interface RemoteThemeRecord {
  accentColor: string;
  themeSettings: StudioThemeSettings;
  rgbCycleSpeed?: RgbCycleSpeed;
  updatedAt: string;
}

const VALID_SPEEDS: ReadonlySet<string> = new Set(['chill', 'normal', 'hyper']);

function normalizeThemeSpeed(value: unknown): RgbCycleSpeed {
  return typeof value === 'string' && VALID_SPEEDS.has(value)
    ? (value as RgbCycleSpeed)
    : 'normal';
}

export function coerceRemoteThemeRecord(raw: unknown): RemoteThemeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawAccent = typeof obj.accentColor === 'string' ? obj.accentColor.trim() : '';
  const accentColor =
    rawAccent === SPECTRUM_THEME_VALUE
      ? SPECTRUM_THEME_VALUE
      : rawAccent === RGB_CHROMA_THEME_VALUE
      ? RGB_CHROMA_THEME_VALUE
      : isValidHexColor(rawAccent)
      ? normalizeHex(rawAccent)
      : '';

  if (!accentColor) return null;

  const rawSettings =
    obj.themeSettings && typeof obj.themeSettings === 'object'
      ? (obj.themeSettings as Partial<StudioThemeSettings>)
      : {};

  const rgbCycleSpeed = normalizeThemeSpeed(rawSettings.rgbCycleSpeed ?? obj.rgbCycleSpeed);

  const themeSettings: StudioThemeSettings = {
    surfaceTone: rawSettings.surfaceTone ?? DEFAULT_THEME_SETTINGS.surfaceTone,
    borderContrast: rawSettings.borderContrast ?? DEFAULT_THEME_SETTINGS.borderContrast,
    badgeStyle: rawSettings.badgeStyle ?? DEFAULT_THEME_SETTINGS.badgeStyle,
    fontStyle: rawSettings.fontStyle ?? DEFAULT_THEME_SETTINGS.fontStyle,
    cardRadius: rawSettings.cardRadius ?? DEFAULT_THEME_SETTINGS.cardRadius,
    gridDensity: rawSettings.gridDensity ?? DEFAULT_THEME_SETTINGS.gridDensity,
    rgbCycleSpeed,
  };

  return {
    accentColor,
    themeSettings,
    rgbCycleSpeed,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

function buildThemeSettingsUrl(dbUrl?: string): string {
  const base = sanitizeFirebaseDbUrl(dbUrl ?? getActiveFirebaseDbUrl());
  return `${base}/settings/theme.json`;
}

export async function pushThemeToFirebase(
  accentColor: string,
  themeSettings: StudioThemeSettings,
  dbUrl?: string
): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const payload: RemoteThemeRecord = {
      accentColor,
      themeSettings: {
        ...themeSettings,
        rgbCycleSpeed: normalizeThemeSpeed(themeSettings.rgbCycleSpeed),
      },
      rgbCycleSpeed: normalizeThemeSpeed(themeSettings.rgbCycleSpeed),
      updatedAt: new Date().toISOString(),
    };
    const res = await fetch(buildThemeSettingsUrl(dbUrl), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchThemeFromFirebase(dbUrl?: string): Promise<RemoteThemeRecord | null> {
  if (typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(buildThemeSettingsUrl(dbUrl), {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return coerceRemoteThemeRecord(data);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function subscribeThemeLive(
  onUpdate: (theme: RemoteThemeRecord) => void,
  dbUrl?: string
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let es: EventSource | null = null;
  const url = buildThemeSettingsUrl(dbUrl);

  const handlePayload = (raw: unknown) => {
    if (disposed) return;
    const coerced = coerceRemoteThemeRecord(raw);
    if (coerced) onUpdate(coerced);
  };

  void fetchThemeFromFirebase(dbUrl).then((initial) => {
    if (initial) handlePayload(initial);
  });

  if (typeof EventSource !== 'undefined') {
    try {
      es = new EventSource(url);
      const onEvent = (ev: MessageEvent<string>) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(ev.data) as { path?: string; data?: unknown };
          if (parsed && parsed.path === '/' && parsed.data) {
            handlePayload(parsed.data);
          } else if (parsed && parsed.path && parsed.path !== '/') {
            void fetchThemeFromFirebase(dbUrl).then((fresh) => {
              if (fresh) handlePayload(fresh);
            });
          }
        } catch {
          // Ignore malformed SSE chunks
        }
      };
      es.addEventListener('put', onEvent);
      es.addEventListener('patch', onEvent);
    } catch {
      es = null;
    }
  }

  return () => {
    disposed = true;
    if (es) {
      es.close();
      es = null;
    }
  };
}
