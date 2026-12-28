import { useEffect, useState } from 'react';

/**
 * Lightweight GPU-friendly presence hook so drawers and modals
 * animate smoothly on both enter and exit before unmounting.
 */
export function useAnimatedPresence(open: boolean, exitDurationMs = 300) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }

    if (!mounted) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || exitDurationMs <= 0) {
      setMounted(false);
      setClosing(false);
      return;
    }

    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [open, mounted, exitDurationMs]);

  return { mounted, closing };
}
