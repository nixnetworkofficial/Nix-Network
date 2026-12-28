import { memo, useEffect, useRef } from 'react';
import { AlertCircle, Clock, Mail } from 'lucide-react';
import { CONTACT_EMAIL, OFFICIAL_DISCORD_INVITE } from '../data/catalog';
import { DiscordIcon } from './SocialIcons';

interface OrderReviewTimerCardProps {
  createdAtIso: string;
  windowHours?: number;
  mode?: 'countdown' | 'elapsed';
  reviewTitle?: string;
  reviewSubtitle?: string;
  variant?: 'full' | 'compact' | 'tracker';
  discordUrl?: string;
  emailAddress?: string;
}

function padTwo(val: number): string {
  return String(Math.max(0, Math.floor(val))).padStart(2, '0');
}

function formatHms(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${padTwo(hours)} : ${padTwo(mins)} : ${padTwo(secs)}`;
}

/**
 * Isolated, zero-re-render 1Hz live order review & delivery window timer.
 * Mutates only isolated DOM refs once per second so the cart, Your Orders tracker,
 * Past Orders drawer, and storefront stay locked at 60fps.
 */
export const OrderReviewTimerCard = memo(function OrderReviewTimerCard({
  createdAtIso,
  windowHours = 24,
  mode = 'countdown',
  reviewTitle,
  reviewSubtitle,
  variant = 'full',
  discordUrl,
  emailAddress,
}: OrderReviewTimerCardProps) {
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const expiredBannerRef = useRef<HTMLDivElement | null>(null);

  const safeHours =
    Number.isFinite(windowHours) && windowHours >= 1 && windowHours <= 168
      ? Math.round(windowHours)
      : 24;

  const title = reviewTitle?.trim() || 'Under Review / In Process';
  const subtitle =
    reviewSubtitle?.trim() ||
    'Our production desk verifies briefs & responds within the estimated window.';

  const resolvedDiscord = discordUrl?.trim() || OFFICIAL_DISCORD_INVITE;
  const resolvedEmail = emailAddress?.trim() || CONTACT_EMAIL;

  useEffect(() => {
    const parsedTime = Date.parse(createdAtIso);
    const createdMs = Number.isFinite(parsedTime) ? parsedTime : Date.now();
    const totalWindowMs = safeHours * 3600 * 1000;

    const updateText = () => {
      const now = Date.now();
      const elapsedMs = Math.max(0, now - createdMs);
      const displayMs =
        mode === 'elapsed' ? elapsedMs : Math.max(0, totalWindowMs - elapsedMs);
      const reachedZero = mode === 'countdown' && displayMs <= 0;

      if (clockRef.current) {
        clockRef.current.textContent = formatHms(displayMs);
        clockRef.current.classList.toggle('text-amber-300', reachedZero);
        clockRef.current.classList.toggle('text-[#00E676]', !reachedZero);
      }

      if (badgeRef.current) {
        if (reachedZero) {
          badgeRef.current.textContent = 'Your timer is reached';
          badgeRef.current.classList.add('text-amber-300');
          badgeRef.current.classList.remove('text-[#71717a]', 'text-[#a1a1aa]');
        } else if (mode === 'elapsed') {
          badgeRef.current.textContent = `Elapsed Time • ${safeHours}h Window`;
          badgeRef.current.classList.remove('text-amber-300');
        } else {
          badgeRef.current.textContent = `Est. Response Window • ${safeHours}h`;
          badgeRef.current.classList.remove('text-amber-300');
        }
      }

      if (expiredBannerRef.current) {
        expiredBannerRef.current.style.display = reachedZero ? 'block' : 'none';
      }
    };

    updateText();
    const interval = window.setInterval(updateText, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateText();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [createdAtIso, safeHours, mode]);

  const initialClock = `${padTwo(mode === 'elapsed' ? 0 : safeHours)} : 00 : 00`;

  const renderExpiredSupport = (compactSpacing = false) => (
    <div
      ref={expiredBannerRef}
      style={{ display: 'none' }}
      className={`${
        compactSpacing ? 'mt-2' : 'mt-2.5'
      } rounded-xl border border-amber-400/35 bg-amber-500/[0.08] px-3 py-2.5 text-left`}
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-amber-200">
            Your timer is reached
          </p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#d4d4d8]">
            Review window completed. Message our priority desk directly with your Order Ref for instant handling.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <a
              href={resolvedDiscord}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-tactile inline-flex items-center gap-1 rounded-md border border-[#5865F2]/45 bg-[#5865F2]/15 px-2 py-1 text-[10px] font-semibold text-white hover:border-[#00E676]/50"
            >
              <DiscordIcon className="h-3 w-3 text-[#7984f5]" />
              <span>Priority Discord</span>
            </a>
            <a
              href={`mailto:${resolvedEmail}`}
              className="btn-tactile inline-flex items-center gap-1 rounded-md border border-[#27272a] bg-black px-2 py-1 text-[10px] font-semibold text-[#e4e4e7] hover:border-[#00E676]/50 hover:text-[#00E676]"
            >
              <Mail className="h-3 w-3 text-[#00E676]" />
              <span>Email Desk</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  if (variant === 'tracker') {
    return (
      <div className="mt-2 rounded-xl border border-[#00E676]/25 bg-black/80 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Clock className="h-3.5 w-3.5 text-[#00E676] shrink-0" />
            <span
              ref={badgeRef}
              className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#a1a1aa]"
            >
              {mode === 'elapsed'
                ? `Elapsed Time • ${safeHours}h Window`
                : `Est. Response Window • ${safeHours}h`}
            </span>
          </div>
          <span
            ref={clockRef}
            className="font-mono tabular-nums text-sm font-extrabold tracking-[0.06em] text-[#00E676] shrink-0"
          >
            {initialClock}
          </span>
        </div>
        {renderExpiredSupport(true)}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="rounded-xl border border-[#00E676]/25 bg-[#080B0A] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="nix-live-dot h-2 w-2 rounded-full bg-[#00E676] shrink-0"
            />
            <span className="text-xs font-semibold text-white truncate">
              {title}
            </span>
          </div>
          <span
            ref={clockRef}
            className="font-mono tabular-nums text-xs font-bold tracking-[0.06em] text-[#00E676] shrink-0"
          >
            {initialClock}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] leading-snug text-[#a1a1aa]">{subtitle}</p>
          <span
            ref={badgeRef}
            className="font-mono text-[10px] font-medium text-[#71717a] shrink-0"
          >
            {mode === 'elapsed'
              ? `Elapsed Time • ${safeHours}h Window`
              : `Est. Response Window • ${safeHours}h`}
          </span>
        </div>
        {renderExpiredSupport(true)}
      </div>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-[#18181b] bg-[#080B0A] p-4 text-left">
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="nix-live-dot mt-1.5 h-2.5 w-2.5 rounded-full bg-[#00E676] shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-bold tracking-tight text-white">
            {title}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#a1a1aa]">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#18181b] bg-black px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="h-3.5 w-3.5 text-[#00E676] shrink-0" />
          <span
            ref={badgeRef}
            className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#a1a1aa]"
          >
            {mode === 'elapsed'
              ? `Elapsed Time • ${safeHours}h Window`
              : `Est. Response Window • ${safeHours}h`}
          </span>
        </div>
        <span
          ref={clockRef}
          className="font-mono tabular-nums text-base font-extrabold tracking-[0.06em] text-[#00E676]"
        >
          {initialClock}
        </span>
      </div>
      {renderExpiredSupport(false)}
    </div>
  );
});
