import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  auditEntryToFirebaseLog,
  clearAuditLogs,
  deleteAuditLogById,
  formatAuditTimestamp,
  type AuditLogEntry,
} from '../utils/auditLogs';
import {
  clearAllSystemLogsInFirebase,
  deleteSystemLogInFirebase,
  fetchAllSystemLogsFromFirebase,
  subscribeOwnerSystemLogsLive,
  type FirebaseLogRecord,
} from '../utils/firebaseSync';
import { useDebouncedValue } from '../utils/useDebouncedValue';

interface ActivityLogsTabProps {
  logs: AuditLogEntry[];
}

type SystemLogFilter = 'ALL' | 'ORDERS' | 'DECISIONS' | 'SYSTEM';

const LOG_FILTER_PILLS: { id: SystemLogFilter; label: string }[] = [
  { id: 'ALL', label: 'All Logs' },
  { id: 'ORDERS', label: 'Orders' },
  { id: 'DECISIONS', label: 'Decisions' },
  { id: 'SYSTEM', label: 'System / Errors' },
];

function getAccentStyle(log: FirebaseLogRecord): {
  barClass: string;
  badgeClass: string;
} {
  if (
    log.severity === 'danger' ||
    log.type === 'ORDER_REJECTED' ||
    log.type === 'PIN_FAILED' ||
    log.type === 'LOGIN_LOCKOUT' ||
    log.type === 'SECURITY_ALERT'
  ) {
    return {
      barClass: 'bg-red-500',
      badgeClass: 'border-red-500/45 bg-red-500/12 text-red-300',
    };
  }
  if (log.badgeLabel?.includes('MANAGER ACTION') || log.actor === 'Manager') {
    return {
      barClass: 'bg-amber-400',
      badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    };
  }
  if (log.severity === 'warning' || log.type === 'ORDER_DELETED' || log.type === 'ORDER_RESET') {
    return {
      barClass: 'bg-amber-400',
      badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-300',
    };
  }
  if (log.type === 'ORDER_SEEN') {
    return {
      barClass: 'bg-cyan-400',
      badgeClass: 'border-cyan-400/45 bg-cyan-500/12 text-cyan-300',
    };
  }
  if (log.category === 'SECURITY') {
    return {
      barClass: 'bg-purple-400',
      badgeClass: 'border-purple-500/40 bg-purple-500/12 text-purple-300',
    };
  }
  if (log.category === 'CATALOG' || log.category === 'THEME_COPY' || log.category === 'SYSTEM') {
    return {
      barClass: 'bg-cyan-400',
      badgeClass: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-300',
    };
  }
  return {
    barClass: 'bg-[#00E676]',
    badgeClass: 'border-[#00E676]/40 bg-[#00E676]/12 text-[#00E676]',
  };
}

function matchesSystemFilter(log: FirebaseLogRecord, filter: SystemLogFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'ORDERS') {
    return log.category === 'ORDER';
  }
  if (filter === 'DECISIONS') {
    return log.category === 'DECISION';
  }
  return (
    log.category === 'SYSTEM' ||
    log.category === 'SECURITY' ||
    log.category === 'CATALOG' ||
    log.category === 'THEME_COPY' ||
    log.severity === 'danger' ||
    log.severity === 'warning'
  );
}

export function ActivityLogsTab({ logs }: ActivityLogsTabProps) {
  const [remoteLogs, setRemoteLogs] = useState<FirebaseLogRecord[]>([]);
  const [syncStatus, setSyncStatus] = useState<
    'connecting' | 'live' | 'polling' | 'offline'
  >('connecting');
  const [refreshing, setRefreshing] = useState(false);

  const [filter, setFilter] = useState<SystemLogFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebouncedValue(searchQuery, 90);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const [suppressedIds, setSuppressedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    return subscribeOwnerSystemLogsLive(
      (records) => setRemoteLogs(records),
      (status) => setSyncStatus(status)
    );
  }, []);

  // Merge live remote logs.json entries with local session audit logs cleanly
  const unifiedLogs = useMemo(() => {
    const byId = new Map<string, FirebaseLogRecord>();
    for (const entry of logs) {
      if (!suppressedIds.has(entry.id)) {
        byId.set(entry.id, auditEntryToFirebaseLog(entry));
      }
    }
    for (const rec of remoteLogs) {
      if (!suppressedIds.has(rec.id)) {
        byId.set(rec.id, rec);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime()
    );
  }, [logs, remoteLogs, suppressedIds]);

  const counts = useMemo(() => {
    const c: Record<SystemLogFilter, number> = {
      ALL: unifiedLogs.length,
      ORDERS: 0,
      DECISIONS: 0,
      SYSTEM: 0,
    };
    for (const item of unifiedLogs) {
      if (matchesSystemFilter(item, 'ORDERS')) c.ORDERS += 1;
      if (matchesSystemFilter(item, 'DECISIONS')) c.DECISIONS += 1;
      if (matchesSystemFilter(item, 'SYSTEM')) c.SYSTEM += 1;
    }
    return c;
  }, [unifiedLogs]);

  const filteredLogs = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return unifiedLogs.filter((log) => {
      if (!matchesSystemFilter(log, filter)) return false;
      if (!q) return true;
      return `${log.badgeLabel} ${log.headline} ${log.subtitle} ${log.refId} ${log.actor} ${log.discordHandle ?? ''} ${log.contact ?? ''} ${log.valueSummary}`
        .toLowerCase()
        .includes(q);
    });
  }, [unifiedLogs, filter, debouncedQuery]);

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const next = await fetchAllSystemLogsFromFirebase();
      setRemoteLogs(next);
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportLogs = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'Nix Network Owner Studio — Brand System & Activity Logs',
      totalEntries: unifiedLogs.length,
      logs: unifiedLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nix-network-system-logs-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportDone(true);
    window.setTimeout(() => setExportDone(false), 1800);
  };

  const handleDeleteSingleLog = (id: string) => {
    setSuppressedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setRemoteLogs((prev) => prev.filter((r) => r.id !== id));
    deleteAuditLogById(id);
    void deleteSystemLogInFirebase(id);
  };

  const handleConfirmClearAllLogs = async () => {
    setSuppressedIds(new Set(unifiedLogs.map((l) => l.id)));
    setRemoteLogs([]);
    setConfirmClearAll(false);
    clearAuditLogs();
    await clearAllSystemLogsInFirebase();
  };

  return (
    <div className="space-y-4">
      {/* Header Controls: Search + Refresh Logs + Export + Clear Logs */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search audit events, NX- ref, actor, or webhook..."
            className="h-10 w-full rounded-xl border border-[#18181b] bg-black pl-9 pr-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#00E676]/45 bg-[#00E676]/12 px-3.5 text-xs font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>{refreshing ? 'Refreshing…' : 'Refresh Logs'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportLogs}
            disabled={unifiedLogs.length === 0}
            className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3.5 text-xs font-semibold text-white hover:border-[#00E676]/50 hover:text-[#00E676] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {exportDone ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#00E676]" />
                <span>Exported</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Export (.JSON)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearAll((prev) => !prev)}
            disabled={unifiedLogs.length === 0}
            className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-black px-3.5 text-xs font-semibold text-[#a1a1aa] hover:border-red-500/40 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Clear All Confirmation Banner (Never clears active customer Orders!) */}
      {confirmClearAll && unifiedLogs.length > 0 && (
        <div className="nix-accordion-in rounded-xl border border-red-500/35 bg-red-500/[0.09] p-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs text-red-200">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <span>
              Clear system audit logs only? Active client orders inside the{' '}
              <strong>Orders</strong> tab remain untouched.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setConfirmClearAll(false)}
              className="btn-tactile rounded-lg border border-[#27272a] bg-black px-3 py-1.5 text-[11px] font-medium text-[#d4d4d8] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClearAllLogs}
              className="btn-tactile rounded-lg border border-red-500/60 bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
            >
              Confirm Clear Logs
            </button>
          </div>
        </div>
      )}

      {/* Filter Pills + Live Sync Telemetry Badge */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#18181b] bg-black/75 p-2">
        {LOG_FILTER_PILLS.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`btn-tactile inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                active
                  ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                  : 'border-[#18181b] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
              }`}
            >
              <span>{pill.label}</span>
              <span className="font-mono tabular-nums text-[10px] opacity-85">
                {counts[pill.id]}
              </span>
            </button>
          );
        })}

        <span
          className={`ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium ${
            syncStatus === 'offline'
              ? 'border-red-500/35 bg-red-500/10 text-red-300'
              : 'border-[#00E676]/30 bg-[#00E676]/10 text-[#00E676]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              syncStatus === 'offline' ? 'bg-red-400' : 'nix-live-dot bg-[#00E676]'
            }`}
          />
          <span>
            {syncStatus === 'live'
              ? 'logs.json Live'
              : syncStatus === 'polling'
              ? 'logs.json Sync (3s)'
              : syncStatus === 'offline'
              ? 'Local Cache'
              : 'Connecting…'}
          </span>
        </span>
      </div>

      {/* Brand-Level Executive Outlined Log Stream */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-2xl border border-[#18181b] bg-black px-6 py-12 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#18181b] bg-[#080B0A] text-[#52525b]">
            <Activity className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-white">
            {unifiedLogs.length === 0
              ? 'No system audit events logged yet'
              : 'No matching log entries'}
          </p>
          <p className="mt-1 text-xs text-[#71717a]">
            Orders, owner status decisions, security unlocks, and CMS updates stream here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map((log) => {
            const accent = getAccentStyle(log);

            return (
              <div
                key={log.id}
                className="nix-cv-card relative overflow-hidden rounded-2xl border border-[rgba(0,230,118,0.22)] bg-[#080B0A]"
              >
                {/* Crisp Left Status Accent Bar */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-1 ${accent.barClass}`}
                />

                <div className="pl-4 pr-3.5 py-3.5 space-y-3">
                  {/* Top Badge + Headline + Timestamp */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.06em] shrink-0 ${accent.badgeClass}`}
                      >
                        {log.badgeLabel}
                      </span>
                      <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                        {log.headline}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-[10.5px] text-[#71717a]">
                        {formatAuditTimestamp(log.timestampIso)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSingleLog(log.id)}
                        aria-label={`Remove log ${log.headline}`}
                        title="Remove log entry"
                        className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#18181b] bg-black text-[#71717a] hover:border-red-500/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Clean Structured 6-Row Key-Value Grid */}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-[#18181b] bg-black/75 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        🆔 Ref / Event ID
                      </p>
                      <p className="mt-0.5 font-mono font-bold text-[#00E676] truncate">
                        {log.refId}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        👤 Client / Actor Name
                      </p>
                      <p className="mt-0.5 font-semibold text-white truncate">
                        {log.actor}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        💬 Discord / Username
                      </p>
                      <p className="mt-0.5 font-mono text-[#e4e4e7] truncate">
                        {log.discordHandle || '—'}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        📱 Contact Details
                      </p>
                      <p className="mt-0.5 font-mono text-[#d4d4d8] truncate">
                        {log.contact || log.deviceLabel || 'Owner Studio / Storefront'}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        💰 Value / Summary
                      </p>
                      <p className="mt-0.5 font-medium text-white truncate" title={log.valueSummary}>
                        {log.valueSummary}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <p className="font-mono text-[9.5px] text-[#71717a]">
                        🕒 Timestamp &amp; Delivery Status
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-[#00E676] truncate">
                        <span>{formatAuditTimestamp(log.timestampIso)}</span>
                        <span className="rounded border border-[#00E676]/35 bg-[#00E676]/10 px-1.5 py-0.5 text-[9px] font-bold shrink-0">
                          Synced to Firebase ✓
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
