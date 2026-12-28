import { useEffect } from 'react';
import { ArrowRight, CheckCircle2, ShieldAlert, X, XCircle } from 'lucide-react';
import type { OrderDecisionEventPayload } from '../utils/orderTracking';

interface OrderDecisionModalProps {
  decisionEvent: OrderDecisionEventPayload | null;
  onDismiss: () => void;
  onOpenYourOrders: () => void;
}

const POPUP_DURATION_MS = 4500;

export function OrderDecisionModal({
  decisionEvent,
  onDismiss,
  onOpenYourOrders,
}: OrderDecisionModalProps) {
  useEffect(() => {
    if (!decisionEvent) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, POPUP_DURATION_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [decisionEvent, onDismiss]);

  if (!decisionEvent) return null;

  const isClaimed = decisionEvent.decision === 'claimed';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={
        isClaimed
          ? 'Your application has been claimed by Nix Network'
          : 'Your application has been rejected by Nix Network'
      }
      onClick={onDismiss}
      className="nix-backdrop-in fixed inset-0 z-[95] flex items-center justify-center bg-black/80 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`nix-modal-in relative w-full max-w-md overflow-hidden rounded-2xl border bg-[#080B0A] p-6 text-center shadow-2xl ${
          isClaimed ? 'border-[#00E676]/60' : 'border-red-500/60'
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-8 top-0 h-[2px] bg-gradient-to-r from-transparent to-transparent ${
            isClaimed ? 'via-[#00E676]' : 'via-red-500'
          }`}
        />

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close notification"
          className="btn-tactile absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#27272a] bg-black text-[#a1a1aa] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center">
          <div
            className={`flex h-16 w-16 items-center justify-center rounded-full border-2 ${
              isClaimed
                ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                : 'border-red-500 bg-red-500/15 text-red-400'
            }`}
          >
            {isClaimed ? (
              <CheckCircle2 className="h-8 w-8" />
            ) : (
              <XCircle className="h-8 w-8" />
            )}
          </div>

          <p
            className={`mt-3.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] ${
              isClaimed ? 'text-[#00E676]' : 'text-red-400'
            }`}
          >
            {isClaimed ? 'Application Claimed • In Production' : 'Application Decision • Update'}
          </p>

          <h3 className="mt-2 text-lg sm:text-xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            {isClaimed
              ? 'Your application has been claimed by Nix Network'
              : 'Your application has been rejected by Nix Network'}
          </h3>

          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#27272a] bg-black px-3 py-1 font-mono text-xs">
            <span className={isClaimed ? 'font-bold text-[#00E676]' : 'font-bold text-red-400'}>
              {decisionEvent.orderRef}
            </span>
            <span className="text-[#52525b]">•</span>
            <span className="text-[#d4d4d8]">{decisionEvent.estimatedTotal}</span>
          </div>

          {!isClaimed && decisionEvent.rejection && (
            <div className="mt-4 w-full rounded-xl border border-red-500/35 bg-red-500/[0.08] p-3 text-left space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-red-300">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>Reason</span>
              </div>
              <p className="text-white leading-snug">
                {decisionEvent.rejection.reason}
              </p>
              <p className="text-[11px] text-[#d4d4d8] leading-snug">
                <strong className="text-red-200">Next Steps:</strong>{' '}
                {decisionEvent.rejection.nextSteps}
              </p>
            </div>
          )}

          {isClaimed && (
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-[#a1a1aa]">
              Our production team has locked your brief and started preparing your deliverables. Track real-time progress inside Your Orders.
            </p>
          )}

          <div className="mt-5 flex w-full flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={onOpenYourOrders}
              className={`btn-tactile inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold ${
                isClaimed
                  ? 'bg-[#00E676] text-black hover:bg-[#19ff96]'
                  : 'border border-red-500/50 bg-red-500/15 text-red-200 hover:bg-red-500/25'
              }`}
            >
              <span>{isClaimed ? 'Open Your Orders Tracker' : 'View Rejection Details'}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* 4.5-second GPU-only scaleX countdown progress bar */}
        <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[#18181b]">
          <div
            key={`${decisionEvent.orderRef}-${decisionEvent.timestampIso}`}
            className={`nix-decision-bar h-full w-full origin-left ${
              isClaimed ? 'bg-[#00E676]' : 'bg-red-500'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
