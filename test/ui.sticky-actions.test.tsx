// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StickyActions } from '../src/components/ui/StickyActions/StickyActions';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('StickyActions', () => {
  it('draws the helper above the actions, in order', () => {
    const { container } = render(
      <StickyActions helper="You will be the first admin.">
        <button type="button">Create</button>
      </StickyActions>
    );
    expect(Array.from(container.firstElementChild!.children, (node) => node.textContent)).toEqual([
      'You will be the first admin.',
      'Create'
    ]);
  });

  it('renders no helper when none is given', () => {
    const { container } = render(
      <StickyActions>
        <button type="button">Save</button>
      </StickyActions>
    );
    expect(container.querySelector('p')).toBeNull();
  });

  it('passes data attributes and the ref to the requested element', () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <StickyActions as="footer" ref={ref} data-match-action-bar="">
        <button type="button">Join</button>
      </StickyActions>
    );
    expect(ref.current?.tagName).toBe('FOOTER');
    expect(ref.current?.hasAttribute('data-match-action-bar')).toBe(true);
    expect(screen.getByRole('button', { name: 'Join' }).parentElement).toBe(ref.current);
  });

  it('reserves its measured height as root scroll padding when asked to', () => {
    let resize = () => {};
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
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(99);
    const root = document.documentElement;
    const { unmount } = render(<StickyActions reservesScrollPadding>a</StickyActions>);
    resize();
    expect(root.style.scrollPaddingBlockEnd).toBe('99px');

    // An error line appearing in the bar makes it taller.
    height.mockReturnValue(115);
    resize();
    expect(root.style.scrollPaddingBlockEnd).toBe('115px');

    unmount();
    expect(root.style.scrollPaddingBlockEnd).toBe('');
  });

  it('lays a pair out differently from a stack', () => {
    const { container } = render(
      <>
        <StickyActions>a</StickyActions>
        <StickyActions layout="row">b</StickyActions>
      </>
    );
    const [stack, row] = Array.from(container.children);
    expect(row?.className).not.toBe(stack?.className);
  });
});
