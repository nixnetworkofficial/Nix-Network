import { memo, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';

interface CartActionControlProps {
  quantity: number;
  label: string;
  itemTitle: string;
  variant?: 'default' | 'free' | 'request';
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemove: () => void;
}

/**
 * Stateful, GPU-composited morphing Cart button / Quantity Control Bar.
 * Transitions smoothly in 300ms using transform/opacity with a refined emerald checkmark confirmation.
 */
export const CartActionControl = memo(function CartActionControl({
  quantity,
  label,
  itemTitle,
  variant = 'default',
  onAdd,
  onIncrement,
  onDecrement,
  onRemove,
}: CartActionControlProps) {
  const isActive = quantity > 0;
  const prevQtyRef = useRef(quantity);
  const [addedPulse, setAddedPulse] = useState(false);

  useEffect(() => {
    if (quantity > prevQtyRef.current) {
      setAddedPulse(true);
      const timer = window.setTimeout(() => setAddedPulse(false), 450);
      prevQtyRef.current = quantity;
      return () => window.clearTimeout(timer);
    }
    prevQtyRef.current = quantity;
  }, [quantity]);

  return (
    <div className="relative h-11 w-full select-none">
      {/* Layer 1: Idle Full-Width Add to Cart Button */}
      <button
        type="button"
        onClick={onAdd}
        tabIndex={isActive ? -1 : 0}
        aria-hidden={isActive}
        className={`absolute inset-0 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#00ff88] text-sm font-bold whitespace-nowrap transition-[transform,opacity,background-color,color] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff88]/70 ${
          variant === 'free'
            ? 'bg-[#00ff88]/15 text-[#00ff88] hover:bg-[#00ff88] hover:text-black'
            : 'bg-[#00ff88]/10 text-[#00ff88] hover:bg-[#00ff88] hover:text-black'
        } ${
          isActive
            ? 'pointer-events-none scale-[0.96] opacity-0'
            : 'pointer-events-auto scale-100 opacity-100 active:scale-[0.97]'
        }`}
      >
        {variant === 'request' ? (
          <>
            <ShoppingCart
              className={`h-4 w-4 shrink-0 transition-transform duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isActive ? '-translate-x-4' : 'translate-x-0'
              }`}
            />
            <span>{label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </>
        ) : (
          <>
            <ShoppingCart
              className={`h-4 w-4 shrink-0 transition-transform duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isActive ? '-translate-x-4' : 'translate-x-0'
              }`}
            />
            <span>{label}</span>
          </>
        )}
      </button>

      {/* Layer 2: Active Morphing Interactive Quantity Control Bar */}
      <div
        role="group"
        aria-label={`Cart quantity controls for ${itemTitle}`}
        aria-hidden={!isActive}
        className={`absolute inset-0 flex h-11 w-full items-center overflow-hidden rounded-xl border border-[#00ff88]/80 bg-[#080B0A] transition-[transform,opacity] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isActive
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none translate-y-1.5 scale-[0.96] opacity-0'
        }`}
      >
        {/* Left: Minus Button */}
        <button
          type="button"
          onClick={onDecrement}
          tabIndex={isActive ? 0 : -1}
          aria-label={`Decrease quantity for ${itemTitle}`}
          className="inline-flex h-full w-11 shrink-0 items-center justify-center text-[#e4e4e7] transition-[background-color,color,transform] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#00ff88]/15 hover:text-white active:scale-92 focus-visible:outline-none focus-visible:bg-[#00ff88]/20"
        >
          <Minus className="h-4 w-4 stroke-[2.4]" />
        </button>

        {/* Center: Slid-over Emerald Check/Cart Icon + Live Spring-Pop Quantity */}
        <div
          className="flex flex-1 min-w-0 items-center justify-center gap-2 px-1"
          aria-live="polite"
        >
          {addedPulse ? (
            <Check className="h-4 w-4 shrink-0 text-[#00ff88] nix-check-pop" />
          ) : (
            <ShoppingCart
              className={`h-4 w-4 shrink-0 text-[#00ff88] ${
                isActive ? 'qty-cart-glide' : ''
              }`}
            />
          )}
          <span
            key={quantity}
            className={`font-mono tabular-nums text-sm font-extrabold text-[#00ff88] leading-none ${
              isActive ? 'qty-number-pop' : ''
            }`}
          >
            {quantity}
          </span>
        </div>

        {/* Right: Plus Button */}
        <button
          type="button"
          onClick={onIncrement}
          tabIndex={isActive ? 0 : -1}
          aria-label={`Increase quantity for ${itemTitle}`}
          className="inline-flex h-full w-11 shrink-0 items-center justify-center text-[#00ff88] transition-[background-color,color,transform] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#00ff88]/20 hover:text-[#66ffb8] active:scale-92 focus-visible:outline-none focus-visible:bg-[#00ff88]/20"
        >
          <Plus className="h-4 w-4 stroke-[2.4]" />
        </button>

        {/* Subtle Vertical Divider */}
        <span
          aria-hidden="true"
          className="h-5 w-px shrink-0 bg-[#00ff88]/25"
        />

        {/* Far Right End: Instant Remove Trash Button */}
        <button
          type="button"
          onClick={onRemove}
          tabIndex={isActive ? 0 : -1}
          aria-label={`Remove ${itemTitle} from cart`}
          title="Remove from cart"
          className="inline-flex h-full w-11 shrink-0 items-center justify-center text-[#a1a1aa] transition-[background-color,color,transform] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-red-500/15 hover:text-red-400 active:scale-92 focus-visible:outline-none focus-visible:bg-red-500/20"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
});
