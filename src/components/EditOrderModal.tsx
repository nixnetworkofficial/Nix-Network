import { useEffect, useState } from 'react';
import {
  Clock,
  FileText,
  IndianRupee,
  Loader2,
  MessageSquare,
  Pencil,
  Save,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  updateOrderDetailsWithSync,
  type FirebaseOrderRecord,
} from '../utils/firebaseSync';
import type { ReceiptLineItem } from '../utils/receiptGenerator';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface EditOrderModalProps {
  record: FirebaseOrderRecord | null;
  actor?: string;
  onClose: () => void;
  onSaved: (updatedRecord: FirebaseOrderRecord) => void;
}

const TIMER_HOUR_PRESETS = [6, 12, 24, 42, 72];

export function EditOrderModal({
  record,
  actor = 'Owner (Admin)',
  onClose,
  onSaved,
}: EditOrderModalProps) {
  const { mounted, closing } = useAnimatedPresence(Boolean(record), 260);
  const [activeRecord, setActiveRecord] = useState<FirebaseOrderRecord | null>(
    record
  );

  const [clientName, setClientName] = useState('');
  const [discordHandle, setDiscordHandle] = useState('');
  const [contact, setContact] = useState('');
  const [total, setTotal] = useState('');
  const [timerHours, setTimerHours] = useState('24');
  const [ownerNote, setOwnerNote] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ReceiptLineItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!record) return;
    setActiveRecord(record);
    setClientName(record.clientName || '');
    setDiscordHandle(record.discordHandle || '');
    setContact(record.contact || '');
    setTotal(record.total || '₹0');
    setTimerHours(String(record.timerHours || 24));
    setOwnerNote(record.ownerNote || '');
    setNotes(record.notes || '');
    setItems(
      Array.isArray(record.items)
        ? record.items.map((it) => ({ ...it, lineNote: it.lineNote || '' }))
        : []
    );
    setErrorMsg(null);
  }, [record]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, saving, onClose]);

  if (!mounted || !activeRecord) return null;

  const handleUpdateItem = (
    idx: number,
    field: 'title' | 'amountLabel' | 'lineNote',
    val: string
  ) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (!clientName.trim()) {
      setErrorMsg('Client name cannot be empty.');
      return;
    }
    if (!discordHandle.trim()) {
      setErrorMsg('Discord handle cannot be empty.');
      return;
    }
    const parsedHours = Number(timerHours);
    if (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 720) {
      setErrorMsg('Review / delivery timer must be between 1 and 720 hours.');
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const { updatedRecord } = await updateOrderDetailsWithSync(activeRecord, {
        clientName,
        discordHandle,
        contact,
        total,
        items,
        timerHours: Math.round(parsedHours),
        ownerNote,
        notes,
        actor,
      });
      onSaved(updatedRecord);
      onClose();
    } catch {
      setErrorMsg('Could not sync changes. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-[105] flex items-center justify-center bg-black/85 p-3 sm:p-4 overflow-y-auto`}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Order #${activeRecord.orderRef}`}
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`${
          closing ? 'nix-modal-out' : 'nix-modal-in'
        } my-auto w-full max-w-[540px] max-h-[90vh] flex flex-col rounded-2xl border border-[#00E676]/40 bg-[#080B0A] shadow-2xl overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#18181b] bg-black px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00E676]/40 bg-[#00E676]/12 text-[#00E676] shrink-0">
              <Pencil className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Edit Order • #{activeRecord.orderRef}
              </h3>
              <p className="font-mono text-[10.5px] text-[#00E676] truncate">
                {activeRecord.orderId} · Live Syncs to Client Tracker
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close edit order modal"
            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-[#080B0A] text-[#71717a] hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Client Info Grid */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white mb-1">
                <User className="h-3 w-3 text-[#00E676]" />
                <span>Client Name *</span>
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client or brand name"
                className="h-9.5 w-full rounded-xl border border-[#27272a] bg-black px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/70 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white mb-1">
                <MessageSquare className="h-3 w-3 text-[#00E676]" />
                <span>Discord Handle *</span>
              </label>
              <input
                type="text"
                value={discordHandle}
                onChange={(e) => setDiscordHandle(e.target.value)}
                placeholder="@username"
                className="h-9.5 w-full rounded-xl border border-[#27272a] bg-black px-3 font-mono text-xs text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/70 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white mb-1">
                <Wallet className="h-3 w-3 text-[#00E676]" />
                <span>Contact Info</span>
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="WhatsApp or Email"
                className="h-9.5 w-full rounded-xl border border-[#27272a] bg-black px-3 font-mono text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/70 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white mb-1">
                <IndianRupee className="h-3 w-3 text-[#00E676]" />
                <span>Total Price (₹)</span>
              </label>
              <input
                type="text"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                placeholder="e.g., ₹2,499"
                className="h-9.5 w-full rounded-xl border border-[#27272a] bg-black px-3 font-mono text-xs font-bold text-[#00E676] placeholder-[#52525b] focus:border-[#00E676]/70 focus:outline-none"
              />
            </div>
          </div>

          {/* Review / Delivery Timer Duration */}
          <div className="rounded-xl border border-[#18181b] bg-black p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <Clock className="h-3.5 w-3.5 text-[#00E676]" />
                <span>Review / Delivery Timer Duration (Hours)</span>
              </label>
              <span className="font-mono text-[10px] text-[#71717a]">
                Recalculates client live countdown immediately
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {TIMER_HOUR_PRESETS.map((hrs) => {
                const active = Number(timerHours) === hrs;
                return (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setTimerHours(String(hrs))}
                    className={`btn-tactile rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                      active
                        ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                        : 'border-[#27272a] bg-[#080B0A] text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    {hrs}h
                  </button>
                );
              })}

              <div className="flex items-center gap-1.5 ml-auto">
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={timerHours}
                  onChange={(e) => setTimerHours(e.target.value)}
                  aria-label="Custom timer hours"
                  className="h-8 w-20 rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-center font-mono text-xs font-bold text-[#00E676] focus:border-[#00E676]/70 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-[#71717a]">hrs</span>
              </div>
            </div>
          </div>

          {/* Public Owner Note / Status Update */}
          <div>
            <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-white mb-1">
              <span>Public Owner Note / Status Update</span>
              <span className="font-mono text-[10px] text-[#00E676]">
                Shown on Client&apos;s Your Orders Card
              </span>
            </label>
            <textarea
              rows={2}
              value={ownerNote}
              onChange={(e) => setOwnerNote(e.target.value)}
              placeholder="e.g., Custom price adjusted after DM chat • First draft drops within 18 hours."
              className="w-full resize-none rounded-xl border border-[#00E676]/30 bg-black px-3 py-2 text-xs text-white placeholder-[#52525b] focus:border-[#00E676] focus:outline-none"
            />
          </div>

          {/* Itemized Line Items & Notes */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#71717a]">
              Itemized Services &amp; Line Notes ({items.length})
            </p>
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={`${activeRecord.orderRef}-edit-item-${idx}`}
                  className="rounded-xl border border-[#18181b] bg-black p-3 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-8">
                      <label className="block font-mono text-[9.5px] uppercase text-[#71717a] mb-0.5">
                        {item.category} · ×{item.quantity}
                      </label>
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => handleUpdateItem(idx, 'title', e.target.value)}
                        className="h-8.5 w-full rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 text-xs font-medium text-white focus:border-[#00E676]/60 focus:outline-none"
                      />
                    </div>
                    <div className="col-span-4">
                      <label className="block font-mono text-[9.5px] uppercase text-[#71717a] mb-0.5">
                        Line Price
                      </label>
                      <input
                        type="text"
                        value={item.amountLabel}
                        onChange={(e) =>
                          handleUpdateItem(idx, 'amountLabel', e.target.value)
                        }
                        className="h-8.5 w-full rounded-lg border border-[#27272a] bg-[#080B0A] px-2.5 font-mono text-xs font-bold text-[#00E676] focus:border-[#00E676]/60 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={item.lineNote || ''}
                      onChange={(e) =>
                        handleUpdateItem(idx, 'lineNote', e.target.value)
                      }
                      placeholder="Optional itemized note (e.g., Includes 4K thumbnail source PSD)"
                      className="h-8 w-full rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-[11px] text-[#e4e4e7] placeholder-[#52525b] focus:border-[#00E676]/50 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Brief / Project Notes */}
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-white mb-1">
              <FileText className="h-3 w-3 text-[#00E676]" />
              <span>Project Brief Notes</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Client project brief details..."
              className="w-full resize-none rounded-xl border border-[#27272a] bg-black px-3 py-2 text-xs text-white placeholder-[#52525b] focus:border-[#00E676]/60 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#18181b] bg-black px-5 py-3.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-tactile h-9.5 rounded-xl border border-[#27272a] bg-[#080B0A] px-4 text-xs font-semibold text-[#d4d4d8] hover:text-white disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-tactile inline-flex h-9.5 items-center gap-1.5 rounded-xl bg-[#00E676] px-4 text-xs font-bold text-black hover:bg-[#19ff96] disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Syncing Live…</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                <span>Save &amp; Sync Order</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
