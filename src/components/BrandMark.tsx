interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Exact vector recreation of the Nix Network stylized ribbon "N." monogram:
 * - Left hollow curved leg (white outline, dark interior)
 * - Right hollow curved leg (white outline, dark interior)
 * - Solid white central diagonal ribbon stroke
 * - Bright neon green circular dot on the bottom-right
 */
export function BrandMark({ size = 34, className = '' }: BrandMarkProps) {
  const height = Math.round(size * 0.78);
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={height}
        viewBox="2 6 98 73"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Left hollow curved outer leg */}
        <path
          d="M29 10L8 74C23.5 74 34.5 65.5 41.2 44L29 10Z"
          fill="#000000"
          stroke="#FFFFFF"
          strokeWidth="2.9"
          strokeLinejoin="miter"
        />

        {/* Right hollow curved outer leg */}
        <path
          d="M52 74H75L96 10C80 10 69.2 18.5 63.1 40L52 74Z"
          fill="#000000"
          stroke="#FFFFFF"
          strokeWidth="2.9"
          strokeLinejoin="miter"
        />

        {/* Solid white central diagonal stroke */}
        <path
          d="M29 10H52L63.1 40L52 74L29 10Z"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinejoin="miter"
        />

        {/* Bright neon green dot on bottom-right */}
        <circle cx="89.5" cy="68.5" r="5.2" fill="#08FF14" className="nix-live-dot" />
      </svg>
    </span>
  );
}

interface BrandLockupProps {
  markSize?: number;
  titleClassName?: string;
  taglineClassName?: string;
  className?: string;
  brandName?: string;
  logoUrl?: string;
  tagline?: string;
}

export function BrandLockup({
  markSize = 40,
  titleClassName = 'text-[17px] leading-tight',
  taglineClassName = 'text-[8.5px] tracking-[0.22em]',
  className = '',
  brandName = 'Nix Network',
  logoUrl,
  tagline = 'CREATIVE • DIGITAL • STRATEGY',
}: BrandLockupProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={brandName}
          className="rounded-lg object-contain shrink-0"
          style={{ width: markSize, height: Math.round(markSize * 0.85) }}
        />
      ) : (
        <BrandMark size={markSize} />
      )}
      <span className="flex flex-col items-start leading-none">
        <span
          className={`font-extrabold tracking-[-0.02em] text-white whitespace-nowrap ${titleClassName}`}
        >
          {brandName}
        </span>
        <span
          className={`mt-1 uppercase font-medium text-[#a1a1aa] whitespace-nowrap ${taglineClassName}`}
        >
          {tagline}
        </span>
      </span>
    </span>
  );
}
