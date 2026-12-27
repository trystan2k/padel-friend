// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ListCard } from '../src/components/ui/ListCard/ListCard';

afterEach(cleanup);

const rows = (names: string[]) => names.map((name) => <span key={name}>{name}</span>);
// The divider is the only hidden span a row of this test holds.
const lines = () =>
  within(screen.getByRole('list'))
    .getAllByRole('listitem')
    .map((item) => item.querySelectorAll('[aria-hidden="true"]').length);

describe('ListCard', () => {
  it('is a named list with a line between rows, also as rows change', () => {
    const { rerender } = render(<ListCard aria-label="Today">{rows(['One'])}</ListCard>);
    expect(screen.getByRole('list', { name: 'Today' }).tagName).toBe('UL');
    expect(lines()).toEqual([0]);
    rerender(<ListCard aria-label="Today">{rows(['One', 'Two'])}</ListCard>);
    expect(lines()).toEqual([0, 1]);
    rerender(<ListCard aria-label="Today">{rows(['Zero', 'One', 'Two'])}</ListCard>);
    expect(lines()).toEqual([0, 1, 1]);
    rerender(<ListCard aria-label="Today">{rows(['Two'])}</ListCard>);
    expect(lines()).toEqual([0]);
  });

  it('skips rows that are not rendered', () => {
    render(
      <ListCard>
        {false}
        <span>Only</span>
        {null}
      </ListCard>
    );
    expect(lines()).toEqual([0]);
  });

  it('keeps list items in an ordered list and drops them for another element', () => {
    const { unmount } = render(<ListCard render={<ol />}>{rows(['One', 'Two'])}</ListCard>);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    unmount();
    render(<ListCard render={<section aria-label="Settings" />}>{rows(['One'])}</ListCard>);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('region', { name: 'Settings' }).textContent).toBe('One');
  });
});
