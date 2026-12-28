import { useEffect, useState } from 'react';

/**
 * Lightweight zero-lag debounce hook for live search inputs.
 * Clears immediately when empty so hitting "Clear" feels instantaneous.
 */
export function useDebouncedValue<T>(value: T, delayMs = 110): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (value === '' || value === null || value === undefined) {
      setDebounced(value);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
