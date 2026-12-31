/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import type { ResultDisputeResolution } from '../src/features/matches/result-dispute-model';
import { ReportUnavailable } from '../src/features/matches/ReportUnavailable';
import { VoidedGroupReport } from '../src/features/matches/VoidedGroupReport';
import { createI18n } from '../src/i18n/config';
import { makeMatchDetail } from './helpers/match-fixtures';
import { resultIds, resultProposal } from './helpers/match-result-fixtures';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children?: ReactNode; to: string }) => <a href={to}>{children}</a>
}));

afterEach(cleanup);

const confirmationId = resultIds[1]!;
const parsed = parseResultProposals([
  {
    ...resultProposal,
    status: 'confirmed',
    received_team_coverage_count: 1,
    team_b_approval_count: 1,
    confirmation: {
      confirmation_id: confirmationId,
      source: 'MANUAL',
      confirmed_at: '2026-10-02T09:20:00Z',
      effective_at: '2026-10-02T09:20:00Z',
      actor_id: resultProposal.teams.team_b[0]!.user_id
    },
    version_timeline: [
      {
        ...resultProposal.version_timeline[0]!,
        status: 'confirmed',
        confirmation_id: confirmationId
      }
    ]
  }
])![0]!;
const resolution: ResultDisputeResolution = {
  resolution_id: resultIds[2]!,
  event_id: parsed.event_id,
  proposal_id: parsed.proposal_id,
  group_number: parsed.group_number,
  resolution_kind: 'first_confirmation',
  amendment_id: null,
  base_confirmation_id: null,
  candidate_version: parsed.version,
  decision: 'void',
  confirmation_id: null,
  actor_id: resultIds[2]!,
  justification: 'Not played.',
  evidence_review_id: null,
  decided_at: '2026-10-04T18:20:00Z'
};

const report = (proposal = parsed) =>
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <VoidedGroupReport
        event={makeMatchDetail({
          event_id: parsed.event_id,
          venue_name: 'Central Courts',
          timezone: 'UTC',
          competition_status: 'ranked'
        })}
        proposal={proposal}
        corrections={{
          amendments: [],
          resolutions: [resolution],
          amendmentsError: false,
          isAdmin: false,
          callerId: parsed.teams.team_a[0].user_id
        }}
      />
    </I18nextProvider>
  );

describe('report of a voided result', () => {
  it('says the result is voided, with its score and who had approved it', () => {
    report();
    expect(screen.getByRole('heading', { level: 1, name: 'Result voided' })).toBeTruthy();
    expect(
      screen.getByText('A community admin voided it. The match counts for nobody.')
    ).toBeTruthy();
    expect(screen.getByText('Voided')).toBeTruthy();
    expect(screen.getByRole('table').closest('main')!.textContent).toContain('Central Courts');
    const about = screen.getByRole('region', { name: 'About this result' });
    // The fixture's players have no name, so the approver reads as an unnamed one.
    expect(about.textContent).toContain('Player approved itFri 2 Oct, 09:20');
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /correction/i })).toBeNull();
  });

  it('names the court once', () => {
    report({ ...parsed, court_label: 'Court 2' });
    const page = screen.getByRole('main').textContent;
    expect(page).toContain('Central Courts · Court 2');
    expect(page).not.toContain('Court Court');
  });

  it('keeps the history, ending with the void, under closed "More details"', async () => {
    report();
    const more = screen.getByRole('button', { name: 'More details' }).parentElement!;
    expect(within(more).getByRole('button', { expanded: false })).toBeTruthy();
    await userEvent.click(screen.getByText('More details'));
    const history = within(more).getByRole('region', { name: 'What happened' });
    const rows = within(history).getAllByRole('term');
    expect(rows.at(-1)!.parentElement!.textContent).toBe('Result voidedSun 4 Oct, 18:20');
  });
});

it('gives a viewer who cannot open a report a way back to the match', () => {
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <ReportUnavailable eventId={parsed.event_id} />
    </I18nextProvider>
  );
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('This report isn’t available');
  expect(screen.getByRole('link', { name: 'Back to match' })).toBeTruthy();
});
