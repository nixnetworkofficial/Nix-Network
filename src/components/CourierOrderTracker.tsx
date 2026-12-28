import { memo } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Mail,
  PackageCheck,
  Send,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import { CONTACT_EMAIL, OFFICIAL_DISCORD_INVITE } from '../data/catalog';
import {
  formatTrackerTimestamp,
  hydratePastOrderTracking,
  type PastOrder,
} from '../utils/orderTracking';
import { OrderReviewTimerCard } from './OrderReviewTimerCard';
import { DiscordIcon } from './SocialIcons';

interface CourierOrderTrackerProps {
  order: PastOrder;
  windowHours?: number;
  timerMode?: 'countdown' | 'elapsed';
  reviewTitle?: string;
  reviewSubtitle?: string;
  discordUrl?: string;
  emailAddress?: string;
  onDownloadReceipt?: () => void;
  compact?: boolean;
}

function StepNode({
  state,
  icon,
}: {
  state: 'done' | 'active' | 'rejected' | 'pending';
  icon: React.ReactNode;
}) {
  if (state === 'rejected') {
    return (
      <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border border-red-500/70 bg-red-500/15 text-red-400 shrink-0">
        {icon}
      </span>
    );
  }
  if (state === 'done') {
    return (
      <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border border-[#00E676] bg-[#00E676] text-black shrink-0">
        {icon}
      </span>
    );
  }
  if (state === 'active') {
    return (
      <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border border-[#00E676] bg-[#00E676]/15 text-[#00E676] shrink-0">
        {icon}
      </span>
    );
  }
  return (
    <span className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border border-[#27272a] bg-[#080B0A] text-[#52525b] shrink-0">
      {icon}
    </span>
  );
}

export const CourierOrderTracker = memo(function CourierOrderTracker({
  order,
  windowHours = 24,
  timerMode = 'countdown',
  reviewTitle,
  reviewSubtitle,
  discordUrl,
  emailAddress,
  onDownloadReceipt,
  compact = false,
}: CourierOrderTrackerProps) {
  const hydrated = hydratePastOrderTracking(order);
  const { lifecycle, tracking } = hydrated;

  const totalQty =
    order.itemCount ??
    order.items.reduce((sum, item) => sum + Math.max(1, item.quantity || 1), 0);

  const isSeen = Boolean(tracking.seenAt) || lifecycle !== 'Order Placed';
  const isClaimed =
    lifecycle === 'Claimed' ||
    lifecycle === 'In Production' ||
    lifecycle === 'Delivered';
  const isInProduction = lifecycle === 'In Production';
  const isDelivered = lifecycle === 'Delivered';
  const isRejected = lifecycle === 'Rejected';
  const isUnderProcess = !isClaimed && !isRejected;

  const resolvedDiscord = discordUrl?.trim() || OFFICIAL_DISCORD_INVITE;
  const resolvedEmail = emailAddress?.trim() || CONTACT_EMAIL;

  const renderChannelIcon = (channel: 'Discord' | 'Telegram' | 'Gmail') => {
    if (channel === 'Discord') {
      return <DiscordIcon className="h-3 w-3 shrink-0 text-[#7289da]" />;
    }
    if (channel === 'Telegram') {
      return <Send className="h-3 w-3 shrink-0 text-sky-400" />;
    }
    return <Mail className="h-3 w-3 shrink-0 text-[#00E676]" />;
  };

  return (
    <div
      className={`rounded-xl border border-[#18181b] bg-[#040605] ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#18181b] pb-2.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full shrink-0 ${
              isRejected
                ? 'bg-red-500'
                : isDelivered
                ? 'bg-[#00E676]'
                : 'nix-live-dot bg-[#00E676]'
            }`}
          />
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#a1a1aa]">
            Live Courier Tracker • A to Z
          </p>
        </div>
        <span className="font-mono text-[10px] text-[#71717a]">
          {order.orderRef}
        </span>
      </div>

      <ol className="relative space-y-0">
        {/* STEP 1: Order Placed */}
        <li className="relative flex gap-3 pb-4">
          <span
            aria-hidden="true"
            className="absolute left-[11px] top-6 bottom-0 w-[1.5px] bg-[#00E676]/45"
          />
          <StepNode state="done" icon={<Check className="h-3.5 w-3.5 stroke-[3]" />} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-bold text-white">1. Order Placed</p>
              <span className="font-mono text-[10px] text-[#71717a]">
                {formatTrackerTimestamp(tracking.placedAt)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#a1a1aa]">
              <span className="inline-flex items-center rounded-md border border-[#00E676]/25 bg-[#00E676]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#00E676]">
                Locked ✓
              </span>
              <span>
                {totalQty} {totalQty === 1 ? 'item' : 'items'} •{' '}
                <strong className="font-mono text-white">{order.estimatedTotal}</strong>
              </span>
            </div>
          </div>
        </li>

        {/* STEP 2: Dispatched to Channels (Social & Inbox Delivery Logs) */}
        <li className="relative flex gap-3 pb-4">
          <span
            aria-hidden="true"
            className={`absolute left-[11px] top-6 bottom-0 w-[1.5px] ${
              isSeen ? 'bg-[#00E676]/45' : 'bg-[#27272a]'
            }`}
          />
          <StepNode state="done" icon={<Send className="h-3 w-3 stroke-[2.5]" />} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-bold text-white">2. Dispatched to Channels</p>
              <span className="font-mono text-[10px] text-[#00E676]">
                3/3 Synced
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              {tracking.dispatches.map((disp) => (
                <div
                  key={disp.channel}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 py-1.5 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderChannelIcon(disp.channel)}
                    <span className="font-medium text-[#e4e4e7] truncate">
                      {disp.channel === 'Gmail'
                        ? `Gmail (${resolvedEmail})`
                        : disp.channel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        disp.delivered ? 'text-[#00E676]' : 'text-amber-300'
                      }`}
                    >
                      {disp.statusLabel}
                    </span>
                    <span className="hidden sm:inline font-mono text-[9.5px] text-[#52525b]">
                      {formatTrackerTimestamp(disp.dispatchedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </li>

        {/* STEP 3: Seen by Nix Network */}
        <li className="relative flex gap-3 pb-4">
          <span
            aria-hidden="true"
            className={`absolute left-[11px] top-6 bottom-0 w-[1.5px] ${
              isRejected
                ? 'bg-red-500/45'
                : isClaimed
                ? 'bg-[#00E676]/45'
                : 'bg-[#27272a]'
            }`}
          />
          <StepNode
            state={isSeen ? 'done' : 'active'}
            icon={<Eye className="h-3.5 w-3.5" />}
          />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-bold text-white">3. Seen by Nix Network</p>
              {isSeen ? (
                <span className="inline-flex items-center rounded-md border border-[#00E676]/35 bg-[#00E676]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00E676]">
                  Seen ✓
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                  Pending Review
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-[10.5px] text-[#71717a]">
              {isSeen
                ? `Verified by Owner Desk • ${formatTrackerTimestamp(
                    tracking.seenAt || tracking.claimedAt || tracking.rejectedAt
                  )}`
                : 'Queued in Nix Network Owner Desk inbox'}
            </p>
          </div>
        </li>

        {/* STEP 4: Decision & Production Status */}
        <li className="relative flex gap-3 pb-4">
          <span
            aria-hidden="true"
            className={`absolute left-[11px] top-6 bottom-0 w-[1.5px] ${
              isRejected
                ? 'bg-red-500/30'
                : isDelivered
                ? 'bg-[#00E676]/45'
                : 'bg-[#27272a]'
            }`}
          />
          <StepNode
            state={
              isRejected ? 'rejected' : isClaimed ? 'done' : 'active'
            }
            icon={
              isRejected ? (
                <XCircle className="h-3.5 w-3.5" />
              ) : isClaimed ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )
            }
          />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-bold text-white">
                4. Decision &amp; Production Status
              </p>
              {isRejected ? (
                <span className="inline-flex items-center rounded-md border border-red-500/45 bg-red-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-red-300">
                  Rejected by Nix Network
                </span>
              ) : isInProduction ? (
                <span className="inline-flex items-center rounded-md border border-[#00E676]/55 bg-[#00E676]/20 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00E676]">
                  Approved • In Production 🚀
                </span>
              ) : isClaimed ? (
                <span className="inline-flex items-center rounded-md border border-[#00E676]/40 bg-[#00E676]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00E676]">
                  Claimed / Approved by Nix Network
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md border border-cyan-400/35 bg-cyan-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                  Under Review / In Process
                </span>
              )}
            </div>

            {isUnderProcess && (
              <>
                <p className="mt-1 text-[11px] text-[#a1a1aa]">
                  Production desk is reviewing your brief &amp; scope.
                </p>
                <OrderReviewTimerCard
                  createdAtIso={order.date}
                  windowHours={windowHours}
                  mode={timerMode}
                  reviewTitle={reviewTitle}
                  reviewSubtitle={reviewSubtitle}
                  variant="tracker"
                  discordUrl={resolvedDiscord}
                  emailAddress={resolvedEmail}
                />
              </>
            )}

            {isClaimed && (
              <div className="mt-1.5 rounded-lg border border-[#00E676]/25 bg-[#00E676]/[0.06] px-2.5 py-2 text-[11px] text-[#d4d4d8]">
                <span className="font-semibold text-[#00E676]">
                  {isInProduction ? 'Actively Building' : 'In Production'}
                </span>{' '}
                •{' '}
                {isInProduction
                  ? 'Approved & started by Nix Network on '
                  : 'Claimed by Nix Network on '}
                <span className="font-mono text-white">
                  {formatTrackerTimestamp(tracking.inTransitAt || tracking.claimedAt)}
                </span>
              </div>
            )}

            {isRejected && tracking.rejection && (
              <div className="mt-2 rounded-xl border border-red-500/40 bg-red-500/[0.08] p-3 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2 border-b border-red-500/20 pb-1.5">
                  <span className="inline-flex items-center gap-1.5 font-bold text-red-300">
                    <ShieldAlert className="h-3.5 w-3.5 text-red-400 shrink-0" />
                    <span>Rejection Details</span>
                  </span>
                  <span className="font-mono text-[10px] text-red-300/80">
                    {formatTrackerTimestamp(tracking.rejectedAt || tracking.rejection.rejectedAt)}
                  </span>
                </div>
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-red-300/80">
                    Why (Exact Reason)
                  </p>
                  <p className="mt-0.5 font-medium text-white leading-relaxed">
                    {tracking.rejection.reason}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-red-300/80">
                    How / Review Note
                  </p>
                  <p className="mt-0.5 text-[#d4d4d8] leading-relaxed">
                    {tracking.rejection.reviewNote}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-red-300/80">
                    Next Steps to Re-Apply
                  </p>
                  <p className="mt-0.5 text-[#e4e4e7] leading-relaxed">
                    {tracking.rejection.nextSteps}
                  </p>
                </div>
              </div>
            )}
          </div>
        </li>

        {/* STEP 5: Courier / Final Delivery Status */}
        <li className="relative flex gap-3">
          <StepNode
            state={
              isRejected
                ? 'rejected'
                : isDelivered
                ? 'done'
                : isClaimed
                ? 'active'
                : 'pending'
            }
            icon={
              isDelivered ? (
                <PackageCheck className="h-3.5 w-3.5" />
              ) : isRejected ? (
                <XCircle className="h-3.5 w-3.5" />
              ) : (
                <Truck className="h-3.5 w-3.5" />
              )
            }
          />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-bold text-white">
                5. Courier / Final Delivery Status
              </p>
              {isRejected ? (
                <span className="font-mono text-[10px] font-semibold text-red-400">
                  Halted after Review
                </span>
              ) : isDelivered ? (
                <span className="inline-flex items-center rounded-md border border-[#00E676]/45 bg-[#00E676]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00E676]">
                  Delivered / Reached ✓
                </span>
              ) : isClaimed ? (
                <span className="inline-flex items-center rounded-md border border-[#00E676]/30 bg-[#00E676]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#00E676]">
                  In Transit / Preparing Assets
                </span>
              ) : (
                <span className="font-mono text-[10px] text-[#71717a]">
                  In Transit / Preparing Assets (Queued)
                </span>
              )}
            </div>

            {isDelivered ? (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#00E676]/30 bg-[#00E676]/10 px-2.5 py-2">
                <span className="font-mono text-[10.5px] text-[#e4e4e7]">
                  Completed on{' '}
                  <strong className="text-[#00E676]">
                    {formatTrackerTimestamp(tracking.deliveredAt)}
                  </strong>
                </span>
                {onDownloadReceipt && (
                  <button
                    type="button"
                    onClick={onDownloadReceipt}
                    className="btn-tactile inline-flex items-center gap-1 rounded-md border border-[#00E676]/50 bg-black px-2 py-1 text-[10px] font-bold text-[#00E676] hover:bg-[#00E676] hover:text-black"
                  >
                    <Download className="h-3 w-3" />
                    <span>Official Receipt</span>
                  </button>
                )}
              </div>
            ) : isRejected ? (
              <p className="mt-1 text-[11px] text-[#a1a1aa]">
                Use the Discord or Email buttons to update your brief and re-submit.
              </p>
            ) : isClaimed ? (
              <p className="mt-1 text-[11px] text-[#a1a1aa]">
                Preparing project deliverables &amp; final handoff links.
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-[#71717a]">
                Unlocks automatically once Nix Network claims your brief.
              </p>
            )}
          </div>
        </li>
      </ol>
    </div>
  );
});
