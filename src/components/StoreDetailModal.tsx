import { useEffect, useRef } from 'react';
import { Check, Layers, ShoppingCart, X } from 'lucide-react';
import type { CatalogItem } from '../data/catalog';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface StoreDetailModalProps {
  item: CatalogItem | null;
  addToCartLabel?: string;
  onClose: () => void;
  onAddToCart: (item: CatalogItem) => void;
}

export function StoreDetailModal({
  item,
  addToCartLabel = 'Add to Cart',
  onClose,
  onAddToCart,
}: StoreDetailModalProps) {
  const { mounted, closing } = useAnimatedPresence(Boolean(item), 260);
  const lastItemRef = useRef<CatalogItem | null>(item);
  if (item) {
    lastItemRef.current = item;
  }
  const activeItem = item ?? lastItemRef.current;

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!mounted || !activeItem) return null;

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4`}
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.title}
      onClick={onClose}
    >
      <div
        className={`${
          closing ? 'nix-modal-out' : 'nix-modal-in'
        } relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#27272a] bg-[#080B0A]`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="btn-tactile absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#27272a] bg-black/85 text-[#a1a1aa] hover:text-white"
          aria-label="Close pack details"
        >
          <X className="h-4 w-4" />
        </button>

        {activeItem.image && (
          <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#18181b] bg-[#050505]">
            <img
              src={activeItem.image}
              alt={activeItem.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#080808] via-transparent to-transparent" />
          </div>
        )}

        <div className="p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#a1a1aa]">
            <span className="text-[#00ff88] font-medium">{activeItem.category}</span>
            {activeItem.formatInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeItem.formatInfo}</span>
              </>
            )}
            {activeItem.accentNote && (
              <>
                <span aria-hidden="true">·</span>
                <span>{activeItem.accentNote}</span>
              </>
            )}
          </div>

          <h3 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-white">
            {activeItem.title}
          </h3>
          <p className="mt-2.5 text-sm leading-relaxed text-[#a1a1aa]">
            {activeItem.summary}
          </p>

          <div className="mt-5 border-t border-[#18181b] pt-5">
            <p className="flex items-center gap-2 text-xs font-medium text-white">
              <Layers className="h-3.5 w-3.5 text-[#00ff88]" />
              What&rsquo;s inside this pack
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {activeItem.deliverables.map((line) => (
                <li
                  key={line}
                  className="flex items-start gap-2 text-sm text-[#d4d4d8]"
                >
                  <Check className="mt-0.5 h-4 w-4 text-[#00ff88] shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4 border-t border-[#18181b] pt-5">
            <div>
              <p className="text-xs text-[#71717a]">
                {activeItem.isFree ? 'Zero-cost unlock via order' : 'One-time creator license'}
              </p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">
                {activeItem.priceLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onAddToCart(activeItem);
                onClose();
              }}
              className="btn-tactile inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#00ff88] px-6 text-sm font-semibold text-black hover:bg-[#19ff96] whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="h-4 w-4" />
              {activeItem.isFree ? 'Claim Free Pack' : addToCartLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
