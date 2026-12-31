import { useEffect, useState } from 'react';
import { holdPageReread } from './authoritative-refresh';

/** While `active`, the route is not read again on return, pull or retry. */
export function useHoldPageReread(active = true) {
  useEffect(() => (active ? holdPageReread() : undefined), [active]);
}

/**
 * For state seeded once from loader data: calls `adopt` during render when a new read handed the
 * component a new seed. `seed` must keep its identity between reads.
 */
export function useNewSeed<T>(seed: T, adopt: (seed: T) => void) {
  const [seen, setSeen] = useState(() => seed);
  if (seen === seed) return;
  setSeen(() => seed);
  adopt(seed);
}
