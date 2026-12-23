import { useEffect, type RefObject } from 'react';

/**
 * Keeps one side of the root scroll padding at the measured height of a bar stuck to that edge, so
 * focus and anchors land clear of it (WCAG 2.4.11), safe area and wrapped lines included.
 */
export function useRootScrollPadding(
  ref: RefObject<HTMLElement | null>,
  property: 'scrollPaddingBlockStart' | 'scrollPaddingBlockEnd',
  enabled = true
) {
  useEffect(() => {
    const bar = ref.current;
    if (!enabled || !bar || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style[property] = `${bar.offsetHeight}px`;
    });
    observer.observe(bar, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style[property] = '';
    };
  }, [ref, property, enabled]);
}
