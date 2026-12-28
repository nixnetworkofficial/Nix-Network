import { Search, ShoppingCart } from 'lucide-react';
import { BrandLockup } from './BrandMark';
import { OrderReceiptIcon } from './PastOrdersDrawer';

interface NavSectionItem {
  id: string;
  label: string;
}

interface NavbarProps {
  activeHub: string;
  sections: NavSectionItem[];
  cartCount: number;
  pastOrdersCount: number;
  brandName?: string;
  logoUrl?: string;
  tagline?: string;
  onNavigateHub: (hub: string) => void;
  onNavigateBgm: () => void;
  onOpenSearch: () => void;
  onOpenOrders: () => void;
  onOpenCart: () => void;
  onScrollTop: () => void;
  onSecretBrandTap?: () => void;
}

export function Navbar({
  activeHub,
  sections,
  cartCount,
  pastOrdersCount,
  brandName,
  logoUrl,
  tagline,
  onNavigateHub,
  onNavigateBgm,
  onOpenSearch,
  onOpenOrders,
  onOpenCart,
  onScrollTop,
  onSecretBrandTap,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-[#18181b] bg-[#040605]/95">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand mark & lockup */}
        <button
          type="button"
          onClick={() => {
            onSecretBrandTap?.();
            onScrollTop();
          }}
          className="inline-flex items-center whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff88]/60 rounded-lg"
          aria-label={`${brandName || 'Nix Network'} home`}
        >
          <BrandLockup
            markSize={40}
            brandName={brandName}
            logoUrl={logoUrl}
            tagline={tagline}
            titleClassName="text-[16px] sm:text-[17px]"
            taglineClassName="text-[7.5px] sm:text-[8px] tracking-[0.2em]"
          />
        </button>

        {/* Zone 2: Dynamic single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#a1a1aa]"
        >
          {sections.slice(0, 4).map((sec) => {
            const active = activeHub === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onNavigateHub(sec.id)}
                className={`relative whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white ${
                  active ? 'text-white' : ''
                }`}
              >
                {sec.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[21px] h-[1.5px] bg-[#00ff88]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onNavigateBgm}
            className="relative whitespace-nowrap shrink-0 py-1 transition-colors hover:text-white"
          >
            Custom AI BGM
          </button>
        </nav>

        {/* Zone 3: Search, Past Orders & Cart action group */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="btn-tactile inline-flex h-10 items-center gap-2 rounded-lg border border-[#18181b] bg-[#080808] px-3 text-sm text-[#a1a1aa] hover:border-[#27272a] hover:text-white whitespace-nowrap shrink-0"
            aria-label="Search (Ctrl+K)"
          >
            <Search className="h-4 w-4 text-[#a1a1aa]" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden lg:inline-block font-mono text-[11px] text-[#71717a] border border-[#27272a] rounded px-1.5 py-0.5 leading-none">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenOrders}
            className="btn-tactile relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#18181b] bg-[#0a0a0a] text-[#d4d4d8] hover:border-[#00ff88]/50 hover:text-white shrink-0"
            aria-label={`Past Orders (${pastOrdersCount} saved)`}
            title="Past Orders"
          >
            <OrderReceiptIcon className="h-[18px] w-[18px]" />
            {pastOrdersCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#00ff88] px-1 font-mono tabular-nums text-[10px] font-bold text-black leading-none">
                {pastOrdersCount > 99 ? '99+' : pastOrdersCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="btn-tactile inline-flex h-10 items-center gap-2 rounded-lg bg-[#00ff88] px-3.5 text-sm font-semibold text-black hover:bg-[#19ff96] whitespace-nowrap shrink-0"
            aria-label={`Open cart drawer (${cartCount} items)`}
          >
            <ShoppingCart className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            <span className="font-mono tabular-nums text-xs font-semibold rounded bg-black/15 px-1.5 py-0.5 leading-none">
              {cartCount}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
