// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from '../src/components/ui/EmptyState/EmptyState';
import { PageHeading } from '../src/components/ui/PageHeading/PageHeading';
import { StatusIntro } from '../src/components/ui/StatusIntro/StatusIntro';

afterEach(cleanup);

describe('StatusIntro', () => {
  it('has exactly one heading that can take focus', () => {
    const ref = createRef<HTMLHeadingElement>();
    render(
      <StatusIntro
        icon="bell-off"
        tone="amber"
        title="Notifications are blocked"
        body="Allow them in your browser."
        pill={<span>Blocked</span>}
        headingRef={ref}
      />
    );
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    ref.current!.focus();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByText('Blocked')).toBeTruthy();
    expect(screen.getByText('Allow them in your browser.')).toBeTruthy();
  });

  it('draws a page heading without a body', () => {
    const { container } = render(<PageHeading title="Push notifications" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Push notifications' })).toBeTruthy();
    expect(container.querySelector('p')).toBeNull();
  });
});

describe('EmptyState', () => {
  it('uses the heading level of the caller and keeps the actions in order', () => {
    render(
      <EmptyState
        icon="check-check"
        title="All caught up"
        body="Nothing needs you."
        headingLevel={3}
        actions={[
          <button key="a" type="button">
            Secondary
          </button>,
          <button key="b" type="button">
            Primary
          </button>
        ]}
      />
    );
    expect(screen.getByRole('heading', { level: 3, name: 'All caught up' })).toBeTruthy();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Secondary',
      'Primary'
    ]);
  });

  it('renders without actions', () => {
    render(<EmptyState icon="search" title="Nothing here yet" body="Try later." />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
