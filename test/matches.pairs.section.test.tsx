/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { ManagementParticipant } from '../src/features/matches/match-management-model';
import type {
  MatchRosterEntry,
  PlannedTeam
} from '../src/features/matches/match-registration-model';

const mocks = vi.hoisted(() => ({
  save: vi.fn<(options: { data: Record<string, unknown> }) => Promise<unknown>>(),
  invalidate: vi.fn<() => Promise<void>>()
}));
vi.mock('../src/features/matches/match-management.functions', () => ({
  setMatchEventPlannedPairs: mocks.save
}));
vi.mock('@tanstack/react-router', () => ({ useRouter: () => ({ invalidate: mocks.invalidate }) }));

import { MatchPairsSection } from '../src/features/matches/MatchPairsSection';

const EVENT = '11111111-1111-4111-8111-111111111111';
const attempt = (order: number) => `22222222-2222-4222-8222-${String(order).padStart(12, '0')}`;
const people = [
  ['Laura Gil', 3.4],
  ['Ana Martin', 3.78],
  ['Pedro Lima', 3.55],
  ['Carlos Diaz', 4.05]
] as const;

function roster(teams: (PlannedTeam | null)[] = [], count = 4): MatchRosterEntry[] {
  return Array.from({ length: count }, (_, index) => {
    const [name, level] = people[index % 4]!;
    const team = teams[index];
    return {
      display_name: name,
      display_level: level,
      is_provisional: false,
      participation: 'playing',
      group_number: Math.floor(index / 4) + 1,
      reserve_position: null,
      registration_source: 'member',
      accepted_order: index + 1,
      ...(team && { planned_team: team })
    };
  });
}
const participants = (entries: MatchRosterEntry[], saved = false): ManagementParticipant[] =>
  entries.map((entry) => ({
    user_id: attempt(entry.accepted_order),
    registration_id: attempt(entry.accepted_order),
    attempt_id: attempt(entry.accepted_order),
    display_name: entry.display_name,
    display_level: entry.display_level,
    is_provisional: false,
    lifecycle: 'accepted',
    participation: 'playing',
    accepted_order: entry.accepted_order,
    ...(saved && entry.accepted_order < 3 && { has_planned_pair: true })
  }));

const paired: PlannedTeam[] = ['team_a', 'team_b', 'team_a', 'team_b'];

function section(
  entries: MatchRosterEntry[] | null,
  { canManage = false, callerOrder = null as number | null, saved = false } = {}
) {
  return (
    <I18nextProvider i18n={createI18n('en')}>
      <MatchPairsSection
        eventId={EVENT}
        roster={entries}
        participants={canManage ? participants(entries ?? roster(), saved) : []}
        callerOrder={callerOrder}
        canManage={canManage}
      />
    </I18nextProvider>
  );
}

beforeEach(() => {
  mocks.save.mockResolvedValue({ status: 'ok' });
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('match pairs section', () => {
  it('shows a player the court of a paired group, their pair first, and no controls', () => {
    render(section(roster(paired), { callerOrder: 3 }));
    const court = screen.getByRole('region', { name: 'Group 1' });
    expect(within(court).getByText('4/4 playing')).toBeTruthy();
    const mine = within(court).getByRole('list', { name: 'Your side' });
    expect(mine.textContent).toContain('You, level 3.55');
    expect(mine.textContent).toContain('Laura Gil');
    expect(screen.getByText('Pairs average 3.48 and 3.92')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('names the sides for a reader who does not play', () => {
    render(section(roster(paired)));
    expect(screen.getByRole('list', { name: 'Team A' }).textContent).toContain('Pedro Lima');
    expect(screen.getByRole('list', { name: 'Team B' }).textContent).toContain('Carlos Diaz');
    expect(screen.getByText('Full')).toBeTruthy();
  });

  it('shows nothing to a player before pairs are set, or for a group that is not full', () => {
    const { container, rerender } = render(section(roster()));
    expect(container.textContent).toBe('');
    rerender(section(roster([], 3), { canManage: true }));
    expect(container.textContent).toBe('');
  });

  it('lets the organizer set pairs with the keyboard and returns focus', async () => {
    render(section(roster(), { canManage: true }));
    expect(screen.getByText('No pairs yet for Group 1.')).toBeTruthy();
    const trigger = screen.getByRole('button', { name: 'Set pairs' });
    await userEvent.click(trigger);
    const sheet = screen.getByRole('dialog', { name: 'Set pairs' });
    const options = within(sheet).getAllByRole('radio');
    expect(options.map((option) => option.getAttribute('aria-labelledby'))).toHaveLength(3);
    expect(within(sheet).getByText('Laura & Ana / Pedro & Carlos')).toBeTruthy();
    expect(within(sheet).getByText('Averages 3.59 and 3.80')).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Clear pairs' })).toBeNull();
    options[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(options[1]!.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save pairs' }));
    // Laura & Pedro against Ana & Carlos.
    expect(mocks.save.mock.calls[0]?.[0].data).toMatchObject({
      event_id: EVENT,
      group_number: 1,
      team_a: [attempt(1), attempt(3)],
      team_b: [attempt(2), attempt(4)]
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(screen.getByRole('status').textContent).toBe('Pairs saved.');
  });

  it('opens on the split that is set and can clear it', async () => {
    render(section(roster(paired), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Change pairs' }));
    const checked = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'));
    expect(checked).toEqual(['false', 'true', 'false']);
    await userEvent.click(screen.getByRole('button', { name: 'Clear pairs' }));
    expect(mocks.save.mock.calls[0]?.[0].data).toMatchObject({ team_a: null, team_b: null });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Pairs cleared.'));
  });

  it('tells the organizer when the players changed', () => {
    render(section(roster(), { canManage: true, saved: true }));
    expect(screen.getByText('The players changed. Set new pairs.')).toBeTruthy();
    expect(screen.getByText('Group 1 has no pairs for its current players.')).toBeTruthy();
  });

  it('keeps the sheet and explains a change made while it was open', async () => {
    mocks.save.mockResolvedValue({ status: 'error', code: 'stale_attempt' });
    const { rerender } = render(section(roster(), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Set pairs' }));
    mocks.invalidate.mockImplementation(async () => {
      rerender(section(roster([], 3), { canManage: true }));
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save pairs' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The players changed. Check the group and try again.'
    );
    // The controls stay usable for the next attempt.
    expect(screen.getByRole('button', { name: 'Save pairs' }).hasAttribute('disabled')).toBe(false);
  });

  it('drops the choice and warns when the players change before saving', async () => {
    const { rerender } = render(section(roster(), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Set pairs' }));
    await userEvent.click(screen.getAllByRole('radio')[2]!);
    expect(screen.queryByRole('alert')).toBeNull();

    // Somebody left and a reserve moved up while the sheet was open.
    const swapped = roster().map((entry, index) =>
      index === 1 ? { ...entry, display_name: 'Marta Ruiz', accepted_order: 5 } : entry
    );
    rerender(section(swapped, { canManage: true }));
    expect(screen.getByRole('alert').textContent).toContain(
      'The players changed. Check the group and try again.'
    );
    const checked = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'));
    expect(checked).toEqual(['true', 'false', 'false']);
    expect(mocks.save).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Save pairs' }));
    expect(mocks.save.mock.calls[0]?.[0].data).toMatchObject({
      team_a: [attempt(1), attempt(3)],
      team_b: [attempt(4), attempt(5)]
    });
  });

  it('does not report a change of players when the roster could not be refreshed', async () => {
    const { rerender } = render(section(roster(), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Set pairs' }));
    rerender(section(null, { canManage: true }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(section(roster(), { canManage: true }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('retries with the same request id after a lost response', async () => {
    mocks.save.mockRejectedValueOnce(new Error('network'));
    render(section(roster(), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Set pairs' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save pairs' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not complete');
    await userEvent.click(screen.getByRole('button', { name: 'Save pairs' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
    expect(mocks.save.mock.calls[1]?.[0].data['request_id']).toBe(
      mocks.save.mock.calls[0]?.[0].data['request_id']
    );
  });

  it('does not send while offline', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(section(roster(), { canManage: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Set pairs' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save pairs' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
    online.mockRestore();
  });

  it('names each group when there are several', () => {
    render(section(roster([...paired], 8), { canManage: true }));
    expect(screen.getByRole('heading', { name: 'Pairs · Group 1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Pairs · Group 2' })).toBeTruthy();
    expect(screen.getAllByRole('list', { name: 'Team A' })).toHaveLength(1);
  });
});
