import { memo, useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}

export const SpotlightCard = memo(function SpotlightCard({
  children,
  className = '',
  style,
  onClick,
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<number | null>(null);

  const updatePointer = (event: PointerEvent<HTMLDivElement>) => {
    // Skip pointer-tracking DOM reads/writes during touch scrolling on mobile devices
    if (event.pointerType === 'touch') return;
    const el = cardRef.current;
    if (!el) return;

    const clientX = event.clientX;
    const clientY = event.clientY;

    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
    }

    frameRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${clientX - rect.left}px`);
      el.style.setProperty('--my', `${clientY - rect.top}px`);
      frameRef.current = null;
    });
  };

  return (
    <div
      ref={cardRef}
      style={style}
      onPointerMove={updatePointer}
      onClick={onClick}
      className={`spotlight-card rounded-2xl ${className}`}
    >
      {children}
    </div>
  );
});
