import { useEffect, useRef, useState, type RefObject } from 'react';

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

/**
 * Reads again one part the loader could not, without reloading what is on screen. What was
 * recovered is valid only while `generation` (the loader data it belongs to) is unchanged, and a
 * read that outlived it neither recovers nor moves focus. The retry button leaves the page with a
 * success, so focus goes to `target`.
 */
export function useRetriedRead<T>(
  generation: readonly unknown[],
  read: () => Promise<T>,
  target: () => RefObject<HTMLElement | null>
) {
  const latest = useRef(generation);
  useEffect(() => {
    latest.current = generation;
  });
  const [recovered, setRecovered] = useState<{
    generation: readonly unknown[];
    value: T;
  } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const focusPending = useRef(false);
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    target().current?.focus();
  });

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    const requested = generation;
    try {
      const value = await read();
      if (!same(latest.current, requested)) return;
      focusPending.current = true;
      setRecovered({ generation: requested, value });
    } catch {
      // The unavailable state stays on screen with its retry.
    } finally {
      setRetrying(false);
    }
  };

  return {
    value: recovered && same(recovered.generation, generation) ? recovered.value : null,
    retrying,
    retry: () => void retry()
  };
}
