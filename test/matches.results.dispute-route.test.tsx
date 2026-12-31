/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAwaitedReads } from '../src/features/matches/awaiting-result-read';
import type { ResultCorrectionsData } from '../src/features/matches/MatchResultCorrections';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { isUpdateBlocked } from '../src/features/pwa/update-guard';
import { createI18n } from '../src/i18n/config';
import { makeMatchDetail } from './helpers/match-fixtures';
import { resultIds, resultProposal } from './helpers/match-result-fixtures';

const mocks = vi.hoisted(() => ({
  resolve: vi.fn<(options: { data: Record<string, unknown> }) => Promise<unknown>>(),
  invalidate: vi.fn<(options?: { sync?: boolean }) => Promise<void>>(),
  navigate: vi.fn<(options: unknown) => Promise<void>>(),
  data: {} as Record<string, unknown>
}));

vi.mock('../src/features/matches/result-amendment.functions', () => ({
  resolveResultDispute: mocks.resolve
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: ReactNode; to: string; search?: object }) => (
    <a href={to} data-search={JSON.stringify(search)}>
      {children}
    </a>
  ),
  getRouteApi: () => ({ useLoaderData: () => mocks.data }),
  useRouter: () => ({ invalidate: mocks.invalidate, navigate: mocks.navigate }),
  createFileRoute: () => (options: object) => ({
    options,
    useParams: () => ({
      eventId: resultProposal.event_id,
      proposalId: resultProposal.proposal_id
    })
  })
}));

import { Route } from '../src/routes/_protected.matches.$eventId.results.$proposalId.dispute';

const ana = resultIds[0]!;
const pedro = resultIds[2]!;

function proposal(overrides: Record<string, unknown> = {}) {
  const value = parseResultProposals([
    {
      ...resultProposal,
      status: 'disputed',
      can_correct: true,
      sets: [
        { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
        { position: 2, team_a_games: 4, team_b_games: 6, completed: true }
      ],
      classification: 'draw',
      dispute_evidence: {
        rejector_id: pedro,
        rejector_name: 'Pedro López',
        reason_code: 'SCORE_INCORRECT',
        reason_note: 'We lost set two.',
        decided_at: '2026-10-02T10:00:00Z'
      },
      version_timeline: [
        {
          ...resultProposal.version_timeline[0],
          status: 'disputed',
          decisions: [
            {
              reviewer_id: pedro,
              reviewer_name: 'Pedro López',
              decision: 'reject',
              reason_code: 'SCORE_INCORRECT',
              reason_note: 'We lost set two.',
              decided_at: '2026-10-02T10:00:00Z'
            }
          ]
        }
      ],
      ...overrides
    }
  ])?.[0];
  if (!value) throw new Error('Invalid disputed fixture');
  return value;
}

const resolution = (decision: 'uphold' | 'void') => ({
  resolution_id: resultIds[3]!,
  event_id: resultProposal.event_id,
  proposal_id: resultProposal.proposal_id,
  group_number: 1,
  resolution_kind: 'first_confirmation' as const,
  amendment_id: null,
  base_confirmation_id: null,
  candidate_version: 1,
  decision,
  confirmation_id: null,
  actor_id: ana,
  justification: 'Checked with the club.',
  evidence_review_id: null,
  decided_at: '2026-10-02T12:00:00Z'
});

const admin: ResultCorrectionsData = {
  amendments: [],
  resolutions: [],
  amendmentsError: false,
  isAdmin: true,
  callerId: ana
};

function page({
  corrections = admin,
  item = proposal(),
  language = 'en',
  match = {}
}: {
  corrections?: ResultCorrectionsData;
  item?: ReturnType<typeof proposal>;
  language?: 'en' | 'es' | 'pt-BR';
  match?: Parameters<typeof makeMatchDetail>[0];
} = {}) {
  mocks.data = {
    event: makeMatchDetail({
      event_id: resultProposal.event_id,
      event_type: 'competitive',
      competition_status: 'ranked',
      league_name: 'Autumn League',
      timezone: 'UTC',
      ...match
    }),
    failed: false,
    proposals: [item],
    proposalsError: false,
    corrections
  };
  const Component = Route.options.component!;
  return (
    <I18nextProvider i18n={createI18n(language)}>
      <Component />
    </I18nextProvider>
  );
}

const heading = () => screen.queryByRole('heading', { level: 1 })?.textContent ?? null;
const radio = (name: string) => screen.getByRole('radio', { name });
const button = (name: string) => screen.queryByRole('button', { name });

afterEach(() => {
  cleanup();
  forgetAwaitedReads();
  vi.clearAllMocks();
});

describe('dispute decision route', () => {
  it.each([
    ['a player or an organizer who is not an admin', { ...admin, isAdmin: false }],
    ['a member of another community, who reads no result', { ...admin, isAdmin: false }]
  ])('shows %s only the unavailable page', (_name, corrections) => {
    render(page({ corrections }));
    expect(screen.getByText('This match is unavailable.')).toBeTruthy();
    expect(screen.queryByText(/Pedro|We lost/)).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows the unavailable page for a result of no such id', () => {
    render(page({ item: proposal({ proposal_id: resultIds[3] }) }));
    expect(screen.getByText('This match is unavailable.')).toBeTruthy();
  });

  it('shows both sides and continues to the score by default, without "You"', () => {
    render(page());
    expect(heading()).toBe('Settle this result');
    expect(screen.getByText('Levels and the league table wait for you.')).toBeTruthy();
    expect(screen.queryByText('You')).toBeNull();
    expect(screen.getByText(/^Player sent /)).toBeTruthy();
    expect(screen.getByText('Pedro says the score is wrong')).toBeTruthy();
    expect(screen.getByText('“We lost set two.”')).toBeTruthy();
    expect(radio('Enter the right score').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Players get 48 hours to check it')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    const link = screen.getByRole('link', { name: 'Continue to score' });
    expect(link.getAttribute('href')).toBe('/matches/$eventId/record');
    expect(JSON.parse(link.dataset['search']!)).toEqual({
      correctionProposalId: resultProposal.proposal_id,
      groupNumber: 1
    });
    expect(screen.getByText('Your decision goes in the activity log.')).toBeTruthy();
  });

  it('leaves levels and the league out for a friendly', () => {
    render(page({ match: { event_type: 'friendly' } }));
    expect(screen.getByText('Nothing counts until you decide.')).toBeTruthy();
  });

  it.each([
    ['uphold', 'Keep it as sent', 'Why keep it as sent?', 'Keep result'],
    ['void', 'Void it', 'Why void it?', 'Void result']
  ])('sends %s only with a reason, then opens the match', async (decision, option, label, send) => {
    mocks.resolve.mockImplementation(({ data }) =>
      Promise.resolve({ status: 'ok', value: {}, replayed: false, data })
    );
    render(page());
    await userEvent.click(radio(option));
    await userEvent.click(button(send)!);
    expect(screen.getByText('Enter a reason.')).toBeTruthy();
    expect(mocks.resolve).not.toHaveBeenCalled();

    const reason = screen.getByRole('textbox', { name: label });
    await userEvent.type(reason, 'Checked{Enter}with the club.');
    await userEvent.click(button(send)!);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    expect(mocks.resolve.mock.calls[0]![0].data).toMatchObject({
      proposal_id: resultProposal.proposal_id,
      expected_base_confirmation_id: null,
      expected_candidate_version: 1,
      decision,
      justification: 'Checked with the club.'
    });
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/matches/$eventId',
      params: { eventId: resultProposal.event_id },
      replace: true,
      state: { disputeSettled: decision }
    });
  });

  it('opens the match only once it has been read again', async () => {
    mocks.resolve.mockResolvedValue({ status: 'ok', value: {}, replayed: false });
    render(page());
    // As the router does: a plain invalidate resolves at once and reloads in the background,
    // so the next page would open on the cached disputed result; `sync` waits for the read.
    let read = false;
    mocks.invalidate.mockImplementation(async (options) => {
      const reload = new Promise<void>((done) => setTimeout(done, 20)).then(() => {
        read = true;
      });
      if (options?.sync) await reload;
    });
    let readWhenOpened: boolean | undefined;
    mocks.navigate.mockImplementation(async () => {
      readWhenOpened = read;
    });
    await userEvent.click(radio('Keep it as sent'));
    await userEvent.type(screen.getByRole('textbox'), 'Checked with the club.');
    await userEvent.click(button('Keep result')!);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    expect(readWhenOpened).toBe(true);
  });

  it('keeps the decision disabled when the read after it is late', async () => {
    mocks.resolve.mockResolvedValue({ status: 'ok', value: {}, replayed: false });
    mocks.invalidate.mockRejectedValue(new Error('slow'));
    render(page());
    await userEvent.click(radio('Keep it as sent'));
    await userEvent.type(screen.getByRole('textbox'), 'Checked with the club.');
    await userEvent.click(button('Keep result')!);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    expect(button('Keep result')!.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('says another admin was faster and shows what was decided', async () => {
    mocks.resolve.mockResolvedValue({
      status: 'conflict',
      code: 'already_resolved',
      resolution_id: resultIds[3],
      decision: 'void'
    });
    const view = render(page());
    mocks.invalidate.mockImplementation(async () => {
      view.rerender(page({ corrections: { ...admin, resolutions: [resolution('void')] } }));
    });
    await userEvent.click(radio('Keep it as sent'));
    await userEvent.type(screen.getByRole('textbox'), 'Fine.');
    await userEvent.click(button('Keep result')!);

    expect(
      await screen.findByText('A decision was already recorded for this result.')
    ).toBeTruthy();
    expect(screen.getByText(/Void the result\. Checked with the club\./)).toBeTruthy();
    expect(screen.getByText('Voided')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('link', { name: 'Done' })).toBeTruthy();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('shows the current state once the score was corrected under the admin', () => {
    const view = render(page());
    const entry = proposal().version_timeline[0]!;
    view.rerender(
      page({
        item: {
          ...proposal(),
          status: 'pending',
          version: 2,
          dispute_evidence: null,
          version_timeline: [
            { ...entry, status: 'superseded' },
            { ...entry, version: 2, status: 'pending' }
          ]
        }
      })
    );
    expect(screen.getByText('The score changed')).toBeTruthy();
    expect(screen.getByText('This result is no longer disputed.')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('keeps the reason when the server refuses to keep a blocked ranked result', async () => {
    mocks.resolve.mockResolvedValue({ status: 'error', code: 'ranked_membership' });
    render(
      page({
        item: proposal({ ranked_blocked: { reason: 'out_of_period', user_ids: [] } })
      })
    );
    const blocked = screen.getByRole('region', { name: "Can't count as Ranked yet" });
    // Below the score, and without a second way to correct: the first option does that.
    expect(
      screen.getByRole('table').compareDocumentPosition(blocked) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Correct result' })).toBeNull();
    await userEvent.click(radio('Keep it as sent'));
    await userEvent.type(screen.getByRole('textbox'), 'Fine.');
    await userEvent.click(button('Keep result')!);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Fine.');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it.each(['es', 'pt-BR'] as const)('promises a check, not a final score, in %s', (language) => {
    render(page({ language }));
    expect(screen.getByText(/48/)).toBeTruthy();
  });
});

describe('dispute decision in progress', () => {
  it('holds an app update while the admin has a reason typed', async () => {
    render(page({ item: proposal({ can_correct: false }) }));
    expect(isUpdateBlocked()).toBe(false);
    await userEvent.type(screen.getByRole('textbox'), 'Checked');
    expect(isUpdateBlocked()).toBe(true);
  });
});
