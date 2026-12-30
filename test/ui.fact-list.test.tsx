/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FactList } from '../src/components/ui/FactList/FactList';

afterEach(cleanup);

describe('FactList', () => {
  it('is a list whose plain rows are neither buttons nor links', () => {
    render(
      <FactList
        aria-label="What changed"
        facts={[
          { key: 'approved', icon: 'check', tone: 'green', title: 'You approved it', meta: 'Sat' },
          { key: 'league', icon: 'scale', title: 'League adds a draw' }
        ]}
      />
    );
    const rows = within(screen.getByRole('list', { name: 'What changed' })).getAllByRole(
      'listitem'
    );
    expect(rows.map((row) => row.textContent)).toEqual([
      'You approved itSat',
      'League adds a draw'
    ]);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('turns a row with a destination into that control, with a chevron', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn<() => void>();
    render(
      <FactList
        facts={[
          {
            key: 'time',
            icon: 'calendar-clock',
            title: 'Change the time or the court',
            // ListRow supplies the name from its title.
            // oxlint-disable-next-line jsx-a11y/control-has-associated-label
            render: <button type="button" onClick={onClick} />
          },
          {
            key: 'league',
            icon: 'trophy',
            title: 'Autumn League',
            // ListRow supplies the name from its title.
            // oxlint-disable-next-line jsx-a11y/anchor-has-content, jsx-a11y/control-has-associated-label
            render: <a href="/league" />
          }
        ]}
      />
    );
    const control = screen.getByRole('button', { name: 'Change the time or the court' });
    await user.click(control);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(control.querySelectorAll('svg')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Autumn League' }).getAttribute('href')).toBe(
      '/league'
    );
  });
});
