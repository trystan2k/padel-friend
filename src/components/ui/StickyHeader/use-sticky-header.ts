import { useEffect, useRef, useState } from 'react';

/**
 * State of a header stuck to the top of the document. `scrolled` turns true once a marker at the
 * very top of the page leaves the viewport; it is false on the server and on the first client
 * render. While mounted, the header's height is also the root scroll padding, so focus and anchors
 * land below it (WCAG 2.4.11).
 */
export function useStickyHeader<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    // Appended to the body so no page layout (flex gaps, positioned ancestors) can move it. iOS
    // rubber-banding keeps it on screen, so overscroll never flickers the state.
    const sentinel = document.createElement('div');
    sentinel.setAttribute('aria-hidden', 'true');
    sentinel.dataset.scrollSentinel = '';
    sentinel.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:1px;pointer-events:none';
    document.body.append(sentinel);
    // The first callback reports the current position, which covers reloads and anchors.
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry) setScrolled(!entry.isIntersecting);
    });
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
      sentinel.remove();
    };
  }, []);

  useEffect(() => {
    const header = ref.current;
    if (!header || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.scrollPaddingBlockStart = `${header.offsetHeight}px`;
    });
    observer.observe(header, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.scrollPaddingBlockStart = '';
    };
  }, []);

  return { ref, scrolled };
}
