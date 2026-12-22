// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { StickyActions } from '../src/components/ui/StickyActions/StickyActions';

afterEach(cleanup);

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
