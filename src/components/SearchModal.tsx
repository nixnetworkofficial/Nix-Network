import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, ShoppingCart, X } from 'lucide-react';
import { ALL_CATALOG_ITEMS, type CatalogItem, type HubId } from '../data/catalog';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { useAnimatedPresence } from '../utils/useAnimatedPresence';

interface SearchModalProps {
  open: boolean;
  items?: CatalogItem[];
  onClose: () => void;
  onAddToCart: (item: CatalogItem) => void;
  onJumpToHub: (hub: HubId, category?: string) => void;
}

const HUB_LABEL: Record<HubId, string> = {
  services: 'Freelance Service',
  store: 'Digital Store',
  tools: 'Apps & Mods',
};

export function SearchModal({
  open,
  items = ALL_CATALOG_ITEMS,
  onClose,
  onAddToCart,
  onJumpToHub,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 90);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const timer = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const results = useMemo(() => {
    const normalized = debouncedQuery.trim().toLowerCase();
    if (!normalized) return items.slice(0, 10);

    return items.filter((item) => {
      const haystack = [
        item.title,
        item.category,
        item.summary,
        item.deliverables.join(' '),
        HUB_LABEL[item.hub],
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalized);
    });
  }, [debouncedQuery, items]);

  const { mounted, closing } = useAnimatedPresence(open, 260);

  if (!mounted) return null;

  return (
    <div
      className={`${
        closing ? 'nix-backdrop-out pointer-events-none' : 'nix-backdrop-in'
      } fixed inset-0 z-50 flex items-start justify-center bg-black/85 px-4 pt-[10vh]`}
      role="dialog"
      aria-modal="true"
      aria-label="Search Nix Network"
      onClick={onClose}
    >
      <div
        className={`${
          closing ? 'nix-modal-out' : 'nix-modal-in'
        } w-full max-w-2xl overflow-hidden rounded-2xl border border-[#27272a] bg-[#080B0A] shadow-2xl`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#18181b] px-4 py-3.5">
          <Search className="h-5 w-5 text-[#00ff88] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Nix Network..."
            className="w-full bg-transparent text-sm sm:text-base text-white placeholder-[#71717a] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-md px-2 py-1 text-xs text-[#a1a1aa] hover:bg-[#18181b] hover:text-white whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#a1a1aa] hover:bg-[#18181b] hover:text-white shrink-0"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          <div className="flex items-center justify-between px-3 py-2 text-xs text-[#71717a]">
            <span>
              {query.trim()
                ? `${results.length} matching result${results.length === 1 ? '' : 's'}`
                : 'Popular across Services, Digital Store & Apps'}
            </span>
            <span className="font-mono hidden sm:inline">Esc to close</span>
          </div>

          {results.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-white">No matches found</p>
              <p className="mt-1 text-xs text-[#71717a]">
                Try searching for &ldquo;Discord&rdquo;, &ldquo;Thumbnail&rdquo;,
                &ldquo;Reels&rdquo;, &ldquo;SFX&rdquo;, &ldquo;FREE&rdquo;, or
                &ldquo;CapCut&rdquo;.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {results.map((item) => (
                <li
                  key={item.id}
                  className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-[#111114]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToHub(item.hub, item.category);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2 text-xs text-[#71717a]">
                      <span className="text-[#10b981] font-medium">
                        {HUB_LABEL[item.hub]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.category}</span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-white truncate">
                      {item.title}
                    </p>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono tabular-nums text-xs font-medium text-white">
                      {item.priceLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToHub(item.hub, item.category)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] text-[#a1a1aa] hover:border-[#27272a] hover:text-white"
                      aria-label={`View ${item.title}`}
                      title="Jump to section"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToCart(item)}
                      className="btn-tactile inline-flex h-8 items-center gap-1 rounded-lg bg-[#00ff88]/10 px-2.5 text-xs font-semibold text-[#00ff88] border border-[#00ff88]/25 hover:bg-[#00ff88] hover:text-black whitespace-nowrap shrink-0"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {item.isRequestOnly
                        ? 'Request'
                        : item.isFree
                        ? 'Claim'
                        : 'Add'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
