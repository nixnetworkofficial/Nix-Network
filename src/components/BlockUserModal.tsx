import { useEffect, useState } from 'react';
import { Ban, Check, Loader2, ShieldAlert, X } from 'lucide-react';
import {
  blockUserInFirebase,
  type BlockedUserRecord,
  type FirebaseOrderRecord,
} from '../utils/firebaseSync';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface BlockUserModalProps {
  record: FirebaseOrderRecord | null;
  onClose: () => void;
  onBlocked: (blocked: BlockedUserRecord) => void;
}

const BLOCK_REASON_CHIPS = [
  'Repeated spam / troll orders',
  'Fake Discord handle / unreachable',
  'Abusive behavior or policy violation',
  'Unpaid / scam risk',
];

export function BlockUserModal({
  record,
  onClose,
  onBlocked,
}: BlockUserModalProps) {
  const { mounted, closing } = useAnimatedPresence(Boolean(record), 260);
  const [activeRecord, setActiveRecord] = useState<FirebaseOrderRecord | null>(
    record
  );

  const [blockDiscord, setBlockDiscord] = useState(true);
  const [blockContact, setBlockContact] = useState(true);
  const [blockUid, setBlockUid] = useState(true);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!record) return;
    setActiveRecord(record);
    setBlockDiscord(Boolean(record.discordHandle?.trim()));
    setBlockContact(Boolean(record.contact?.trim()));
    setBlockUid(Boolean(record.clientUid?.trim()));
    setReason('');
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

  const hasDiscord = Boolean(activeRecord.discordHandle?.trim());
  const hasContact = Boolean(activeRecord.contact?.trim());
  const hasUid = Boolean(activeRecord.clientUid?.trim());

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const targetDiscord = blockDiscord && hasDiscord ? activeRecord.discordHandle : undefined;
    const targetContact = blockContact && hasContact ? activeRecord.contact : undefined;
    const targetUid = blockUid && hasUid ? activeRecord.clientUid : undefined;

    if (!targetDiscord && !targetContact && !targetUid) {
      setErrorMsg('Select at least one identifier (Discord, Contact, or Device UID) to block.');
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const { record: createdBlock } = await blockUserInFirebase({
        discordHandle: targetDiscord,
        contact: targetContact,
        clientUid: targetUid,
        clientName: activeRecord.clientName,
        reason: reason.trim() || undefined,
        actor: 'Owner (Admin)',
      });
      onBlocked(createdBlock);
      onClose();
    } catch {
      setErrorMsg('Could not sync block rule to Firebase. Please retry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-[105] flex items-center justify-center bg-black/85 p-4`}
      role="dialog"
      aria-modal="true"
      aria-label={`Block User #${activeRecord.orderRef}`}
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className={`${
          closing ? 'nix-modal-out' : 'nix-modal-in'
        } w-full max-w-[460px] rounded-2xl border border-red-500/45 bg-[#080B0A] p-5 shadow-2xl space-y-4`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/45 bg-red-500/15 text-red-400 shrink-0">
              <Ban className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Block Client &amp; Prevent Checkout
              </h3>
              <p className="text-[11px] text-[#a1a1aa] truncate">
                {activeRecord.clientName} · Order #{activeRecord.orderRef}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close block user modal"
            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#71717a] hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Select Identifiers to Block */}
        <div className="space-y-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#71717a]">
            Select Identifiers to Ban
          </p>

          {hasDiscord && (
            <button
              type="button"
              onClick={() => setBlockDiscord((v) => !v)}
              className={`btn-tactile flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs ${
                blockDiscord
                  ? 'border-red-500/55 bg-red-500/12 text-white'
                  : 'border-[#27272a] bg-black text-[#a1a1aa]'
              }`}
            >
              <div className="min-w-0">
                <span className="block font-mono text-[9.5px] uppercase text-[#71717a]">
                  Discord Handle
                </span>
                <span className="font-mono font-bold text-red-200 truncate block">
                  {activeRecord.discordHandle}
                </span>
              </div>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md border shrink-0 ${
                  blockDiscord
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-[#3f3f46] bg-[#080B0A] text-transparent'
                }`}
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
            </button>
          )}

          {hasContact && (
            <button
              type="button"
              onClick={() => setBlockContact((v) => !v)}
              className={`btn-tactile flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs ${
                blockContact
                  ? 'border-red-500/55 bg-red-500/12 text-white'
                  : 'border-[#27272a] bg-black text-[#a1a1aa]'
              }`}
            >
              <div className="min-w-0">
                <span className="block font-mono text-[9.5px] uppercase text-[#71717a]">
                  WhatsApp / Email Contact
                </span>
                <span className="font-mono font-semibold text-white truncate block">
                  {activeRecord.contact}
                </span>
              </div>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md border shrink-0 ${
                  blockContact
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-[#3f3f46] bg-[#080B0A] text-transparent'
                }`}
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
            </button>
          )}

          {hasUid && (
            <button
              type="button"
              onClick={() => setBlockUid((v) => !v)}
              className={`btn-tactile flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs ${
                blockUid
                  ? 'border-red-500/55 bg-red-500/12 text-white'
                  : 'border-[#27272a] bg-black text-[#a1a1aa]'
              }`}
            >
              <div className="min-w-0">
                <span className="block font-mono text-[9.5px] uppercase text-[#71717a]">
                  Browser / Device Fingerprint UID
                </span>
                <span className="font-mono text-[11px] font-semibold text-red-200 truncate block">
                  {activeRecord.clientUid}
                </span>
              </div>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md border shrink-0 ${
                  blockUid
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-[#3f3f46] bg-[#080B0A] text-transparent'
                }`}
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
            </button>
          )}
        </div>

        {/* Block Reason */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {BLOCK_REASON_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setReason(chip)}
                className={`btn-tactile rounded-full border px-2.5 py-1 text-[10.5px] font-medium ${
                  reason === chip
                    ? 'border-red-500 bg-red-500/20 text-red-200'
                    : 'border-[#27272a] bg-black text-[#a1a1aa] hover:text-white'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-white mb-1">
              Block Reason (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Spam / Repeated fake orders"
              className="h-9.5 w-full rounded-xl border border-[#27272a] bg-black px-3 text-xs text-white placeholder-[#52525b] focus:border-red-500/60 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.06] px-3 py-2 text-[11px] text-red-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
          <span>
            Blocked users are stopped at checkout with an &ldquo;Order Access Restricted&rdquo; alert and can be unblocked anytime in Security.
          </span>
        </div>

        {errorMsg && (
          <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-tactile h-9 rounded-xl border border-[#27272a] bg-black px-4 text-xs font-semibold text-[#d4d4d8] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Blocking…</span>
              </>
            ) : (
              <>
                <Ban className="h-3.5 w-3.5" />
                <span>Confirm Block User</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
