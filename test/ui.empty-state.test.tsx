/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from '../src/components/ui/EmptyState/EmptyState';

afterEach(cleanup);

describe('EmptyState', () => {
  it('takes its heading level from the caller and draws no action row without actions', () => {
    const { container } = render(
      <EmptyState icon="calendar-search" title="Nothing" body="Try later" headingLevel={3} />
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Nothing' })).toBeTruthy();
    expect(container.querySelector('button, a')).toBeNull();
  });
  it('keeps up to two actions in the given order', () => {
    render(
      <EmptyState
        icon="search"
        title="Nothing"
        body="Try later"
        actions={[
          <button key="a" type="button">
            Find
          </button>,
          <button key="b" type="button">
            Create
          </button>
        ]}
      />
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Find',
      'Create'
    ]);
  });
});
