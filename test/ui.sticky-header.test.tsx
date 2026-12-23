// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppHeader } from '../src/components/ui/AppHeader/AppHeader';
import { TopBar } from '../src/components/ui/TopBar/TopBar';

let intersect: (isIntersecting: boolean) => void;
let resize: () => void;
const disconnect = vi.fn<() => void>();

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (isIntersecting) => act(() => callback([{ isIntersecting }]));
      }
      observe = vi.fn<() => void>();
      disconnect = disconnect;
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = vi.fn<() => void>();
      disconnect = vi.fn<() => void>();
    }
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sentinel = () => document.querySelector('[data-scroll-sentinel]');

describe.each([
  ['AppHeader', <AppHeader key="app" brand="Padel Friend" />],
  ['TopBar', <TopBar key="top" title="Matches" />]
])('sticky %s', (_name, element) => {
  it('gains the scrolled style while the page top is out of view', () => {
    const { getByRole } = render(element);
    const header = getByRole('banner');
    const atTop = header.className;
    expect(sentinel()).not.toBeNull();

    intersect(true);
    expect(header.className).toBe(atTop);
    intersect(false);
    expect(header.className).not.toBe(atTop);
    intersect(true);
    expect(header.className).toBe(atTop);
  });

  it('keeps the root scroll padding at its height and cleans up on unmount', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(72);
    const { unmount } = render(element);
    resize();
    expect(document.documentElement.style.scrollPaddingBlockStart).toBe('72px');

    unmount();
    expect(document.documentElement.style.scrollPaddingBlockStart).toBe('');
    expect(sentinel()).toBeNull();
    expect(disconnect).toHaveBeenCalled();
  });
});
