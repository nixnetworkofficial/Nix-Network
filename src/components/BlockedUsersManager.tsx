import { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import {
  blockUserInFirebase,
  fetchAllBlockedUsersFromFirebase,
  subscribeOwnerBlockedUsersLive,
  unblockUserInFirebase,
  type BlockedUserRecord,
} from '../utils/firebaseSync';
import { formatAuditTimestamp } from '../utils/auditLogs';

export function BlockedUsersManager() {
  const [blockedList, setBlockedList] = useState<BlockedUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<
    'connecting' | 'live' | 'polling' | 'offline'
  >('connecting');
  const [refreshing, setRefreshing] = useState(false);

  const [discordInput, setDiscordInput] = useState('');
  const [contactInput, setContactInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    return subscribeOwnerBlockedUsersLive(
      (records) => {
        setBlockedList(records);
        setLoading(false);
      },
      (status) => setSyncStatus(status)
    );
  }, []);

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const list = await fetchAllBlockedUsersFromFirebase();
      setBlockedList(list);
    } finally {
      setRefreshing(false);
    }
  };

  const handleManualBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;

    const cleanDiscord = discordInput.trim();
    const cleanContact = contactInput.trim();
    if (!cleanDiscord && !cleanContact) {
      setFormError('Enter at least a Discord handle or WhatsApp/Email contact to block.');
      return;
    }

    setFormError(null);
    setAdding(true);
    try {
      const { record } = await blockUserInFirebase({
        discordHandle: cleanDiscord || undefined,
        contact: cleanContact || undefined,
        reason: reasonInput.trim() || undefined,
        actor: 'Owner (Admin)',
      });
      setBlockedList((prev) => [
        record,
        ...prev.filter((b) => b.id !== record.id),
      ]);
      setDiscordInput('');
      setContactInput('');
      setReasonInput('');
      setStatusBanner(
        `Blocked ${record.discordHandle || record.contact} — checkout restricted.`
      );
      window.setTimeout(() => setStatusBanner(null), 3200);
    } catch {
      setFormError('Failed to save block entry to Firebase.');
    } finally {
      setAdding(false);
    }
  };

  const handleUnblock = async (entry: BlockedUserRecord) => {
    if (unblockingId) return;
    setUnblockingId(entry.id);
    setBlockedList((prev) => prev.filter((b) => b.id !== entry.id));
    try {
      await unblockUserInFirebase(entry, 'Owner (Admin)');
      setStatusBanner(
        `Unblocked ${entry.discordHandle || entry.contact || entry.clientUid}.`
      );
      window.setTimeout(() => setStatusBanner(null), 2800);
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-red-500/30 bg-black p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/12 text-red-400">
            <Ban className="h-3.5 w-3.5" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-white">
              Blocked Users &amp; Handles
            </h3>
            <p className="text-[10.5px] text-[#71717a]">
              Real-time anti-spam blocklist synced via Firebase (blockedUsers.json)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
              syncStatus === 'offline'
                ? 'border-red-500/35 bg-red-500/10 text-red-300'
                : 'border-[#00E676]/30 bg-[#00E676]/10 text-[#00E676]'
            }`}
          >
            <span className="font-mono tabular-nums font-bold">
              {blockedList.length} blocked
            </span>
          </span>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            aria-label="Refresh blocked users"
            className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#27272a] bg-[#080B0A] text-[#a1a1aa] hover:text-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Manual Block Form */}
      <form
        onSubmit={handleManualBlock}
        className="rounded-xl border border-[#18181b] bg-[#080B0A] p-3 space-y-2.5"
      >
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#a1a1aa]">
          Manually Block Discord Handle / Contact
        </p>

        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={discordInput}
            onChange={(e) => {
              setDiscordInput(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="Discord handle (e.g., @spamuser)"
            className="h-9 w-full rounded-lg border border-[#27272a] bg-black px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-red-500/60 focus:outline-none"
          />
          <input
            type="text"
            value={contactInput}
            onChange={(e) => {
              setContactInput(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="Phone or Email (e.g., 9876543210)"
            className="h-9 w-full rounded-lg border border-[#27272a] bg-black px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-red-500/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="Optional block reason (e.g., Repeated spam checkouts)"
            className="h-9 flex-1 rounded-lg border border-[#27272a] bg-black px-3 text-xs text-white placeholder-[#52525b] focus:border-red-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding}
            className="btn-tactile inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-red-500/60 bg-red-600 px-3.5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60 shrink-0"
          >
            {adding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Block Handle / Contact</span>
          </button>
        </div>

        {formError && (
          <p className="text-[11px] font-medium text-red-300">{formError}</p>
        )}
      </form>

      {statusBanner && (
        <div className="nix-accordion-in flex items-center gap-2 rounded-xl border border-[#00E676]/35 bg-[#00E676]/10 px-3 py-2 text-xs font-medium text-[#00E676]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Blocked Entries List */}
      {loading ? (
        <div className="py-6 text-center text-xs text-[#71717a]">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-red-400 mb-2" />
          Syncing blocked list…
        </div>
      ) : blockedList.length === 0 ? (
        <div className="rounded-xl border border-[#18181b] bg-[#080B0A] px-4 py-6 text-center space-y-1">
          <ShieldAlert className="mx-auto h-5 w-5 text-[#52525b]" />
          <p className="text-xs font-semibold text-white">No blocked users or handles</p>
          <p className="text-[11px] text-[#71717a]">
            Block any abusive client from Orders Desk or manually above.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
          {blockedList.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-red-500/25 bg-[#080B0A] px-3 py-2.5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {entry.discordHandle && (
                    <span className="rounded-md border border-red-500/40 bg-red-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-red-200">
                      {entry.discordHandle}
                    </span>
                  )}
                  {entry.contact && (
                    <span className="rounded-md border border-[#27272a] bg-black px-2 py-0.5 font-mono text-[10.5px] text-[#e4e4e7]">
                      {entry.contact}
                    </span>
                  )}
                  {entry.clientUid && (
                    <span className="rounded-md border border-[#27272a] bg-black px-1.5 py-0.5 font-mono text-[9.5px] text-[#71717a]">
                      {entry.clientUid}
                    </span>
                  )}
                  {entry.clientName && (
                    <span className="text-[11px] font-medium text-[#a1a1aa]">
                      ({entry.clientName})
                    </span>
                  )}
                </div>

                {entry.reason && (
                  <p className="text-[11px] text-red-300/90">
                    Reason: {entry.reason}
                  </p>
                )}

                <p className="font-mono text-[9.5px] text-[#71717a]">
                  Blocked {formatAuditTimestamp(entry.blockedAt)} · by{' '}
                  {entry.blockedBy || 'Owner (Admin)'}
                </p>
              </div>

              <button
                type="button"
                disabled={unblockingId === entry.id}
                onClick={() => handleUnblock(entry)}
                className="btn-tactile inline-flex h-8 items-center gap-1 rounded-lg border border-[#00E676]/45 bg-[#00E676]/12 px-2.5 text-[11px] font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black disabled:opacity-50 shrink-0"
              >
                {unblockingId === entry.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                <span>Unblock</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
