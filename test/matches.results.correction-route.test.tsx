/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAwaitedReads } from '../src/features/matches/awaiting-result-read';
import { styles as buttonStyles } from '../src/components/ui/Button/button.styles';
import { styles as textAreaStyles } from '../src/components/ui/TextField/text-area-field.styles';
import { hasStyle } from './helpers/stylex';
import type { ResultCorrectionsData } from '../src/features/matches/MatchResultCorrections';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import type { ResultAmendment } from '../src/features/matches/result-amendment-model';
import { createI18n } from '../src/i18n/config';
import { makeMatchDetail } from './helpers/match-fixtures';
import { resultIds, resultProposal } from './helpers/match-result-fixtures';

type Command = (options: { data: Record<string, unknown> }) => Promise<unknown>;

const mocks = vi.hoisted(() => ({
  request: vi.fn<Command>(),
  review: vi.fn<Command>(),
  cancel: vi.fn<Command>(),
  resolve: vi.fn<Command>(),
  invalidate: vi.fn<() => Promise<void>>(),
  navigate: vi.fn<(options: unknown) => Promise<void>>(),
  data: {} as Record<string, unknown>
}));

vi.mock('../src/features/matches/result-amendment.functions', () => ({
  requestResultAmendment: mocks.request,
  reviewResultAmendment: mocks.review,
  cancelResultAmendment: mocks.cancel,
  resolveResultDispute: mocks.resolve
}));
vi.mock('../src/features/result-repairs/repair.functions', () => ({
  retryResultRepair: vi.fn<() => void>()
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    search,
    className,
    disabled
  }: {
    disabled?: boolean;
    children: ReactNode;
    to: string;
    search?: object;
    className?: string;
  }) => (
    <a
      href={to}
      data-search={JSON.stringify(search)}
      className={className}
      aria-disabled={disabled || undefined}
    >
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

import { Route } from '../src/routes/_protected.matches.$eventId.results.$proposalId.correction';

const you = resultIds[0]!;
const carlos = resultIds[1]!;
const pedro = resultIds[2]!;
const ana = resultIds[3]!;
const BASE = '11111111-0000-4000-8000-000000000001';
const AMENDMENT = 'aaaaaaaa-0000-4000-8000-00000000000a';
const names = {
  [you]: 'Tiago Reis',
  [carlos]: 'Carlos Díaz',
  [pedro]: 'Pedro López',
  [ana]: 'Ana Martínez'
};
const player = (user_id: string) => ({
  user_id,
  display_name: names[user_id]!,
  is_provisional: false
});

const sets = [
  { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
  { position: 2, team_a_games: 4, team_b_games: 6, completed: true }
];

function confirmed() {
  const value = parseResultProposals([
    {
      ...resultProposal,
      status: 'confirmed',
      teams: { team_a: [player(you), player(carlos)], team_b: [player(pedro), player(ana)] },
      sets,
      classification: 'draw',
      confirmation: {
        confirmation_id: BASE,
        source: 'AUTO_48H',
        confirmed_at: '2026-10-03T12:00:00Z',
        effective_at: '2026-10-03T12:00:00Z',
        actor_id: null
      },
      version_timeline: [
        { ...resultProposal.version_timeline[0], status: 'confirmed', confirmation_id: BASE }
      ]
    }
  ])?.[0];
  if (!value) throw new Error('Invalid confirmed fixture');
  return value;
}

function amendment(overrides: Partial<ResultAmendment> = {}): ResultAmendment {
  return {
    amendment_id: AMENDMENT,
    event_id: resultProposal.event_id,
    proposal_id: resultProposal.proposal_id,
    group_number: 1,
    lifecycle: 'requested',
    base_confirmation_id: BASE,
    base_version: 1,
    official_confirmation_id: BASE,
    requester_id: you,
    reason: 'We played a third set.',
    category: 'SCORE',
    requested_at: '2026-10-04T10:00:00Z',
    candidate: null,
    decision: null,
    pending_application: false,
    repair_job_id: null,
    repair: null,
    resolution: null,
    can_resolve: false,
    can_submit_candidate: false,
    can_approve: false,
    can_reject: false,
    can_cancel: false,
    ...overrides
  };
}

const candidate: NonNullable<ResultAmendment['candidate']> = {
  version: 1,
  submitted_by: ana,
  submitted_at: '2026-10-04T18:00:00Z',
  review_deadline_at: '2026-10-06T18:00:00Z',
  teams: { team_a: [you, carlos], team_b: [pedro, ana] },
  sets: [...sets, { position: 3, team_a_games: 6, team_b_games: 3, completed: true }],
  classification: 'team_a',
  played_at_utc: '2020-01-01T12:00:00Z',
  played_at_local: '2020-01-01 12:00:00',
  played_at_offset_seconds: 0,
  court_label: null,
  team_a_approval_count: 0,
  team_b_approval_count: 1,
  required_team_coverage_count: 2,
  received_team_coverage_count: 1,
  caller_decision: null
};

const review = (overrides: Partial<ResultAmendment> = {}) =>
  amendment({
    lifecycle: 'proposal_pending',
    candidate,
    can_approve: true,
    can_reject: true,
    ...overrides
  });

const corrections = (overrides: Partial<ResultCorrectionsData> = {}): ResultCorrectionsData => ({
  amendments: [],
  resolutions: [],
  amendmentsError: false,
  isAdmin: false,
  callerId: you,
  ...overrides
});

function page(
  data: ResultCorrectionsData = corrections(),
  language: 'en' | 'es' = 'en',
  asOf = '2026-10-04T20:00:00Z'
) {
  mocks.data = {
    event: makeMatchDetail({
      event_id: resultProposal.event_id,
      creator_id: 'creator-id',
      event_type: 'competitive',
      competition_status: 'ranked',
      league_name: 'Autumn League',
      timezone: 'UTC',
      as_of: asOf
    }),
    failed: false,
    proposals: [confirmed()],
    proposalsError: false,
    corrections: data
  };
  const Component = Route.options.component!;
  return (
    <I18nextProvider i18n={createI18n(language)}>
      <Component />
    </I18nextProvider>
  );
}

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const button = (name: string) => screen.queryByRole('button', { name });
const link = (name: string) => screen.queryByRole('link', { name });

const receipt = () =>
  Promise.resolve({ status: 'ok', value: { amendment_id: AMENDMENT }, replayed: false });

async function fill(category: string, text: string) {
  await userEvent.click(screen.getByRole('radio', { name: category }));
  await userEvent.type(screen.getByRole('textbox'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Request correction' }));
}

afterEach(() => {
  cleanup();
  forgetAwaitedReads();
  // Reset, not clear: a test's refresh must not reach into the next one.
  vi.resetAllMocks();
});

describe('correction route', () => {
  it.each([
    [
      'a player of the group',
      { callerId: you },
      'The organizer or an admin enters the right score.'
    ],
    ['the organizer', { callerId: 'creator-id' }, 'Next, you enter the right score.'],
    ['an admin', { callerId: 'other', isAdmin: true }, 'Next, you enter the right score.']
  ])('offers the form to %s', (_name, access, helper) => {
    render(page(corrections(access)));
    expect(heading()).toBe('What should change?');
    expect(
      screen.getByText('This result stays valid until a correction is approved.')
    ).toBeTruthy();
    expect(screen.getByText(helper)).toBeTruthy();
    expect(screen.getAllByRole('radio').map((item) => item.textContent)).toEqual([
      'Score',
      'Teams',
      'Players',
      'Something else'
    ]);
  });

  it('shows the unavailable page to a reader who did not play', () => {
    render(page(corrections({ callerId: 'other' })));
    expect(screen.getByText('This match is unavailable.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('offers no form when the corrections cannot be read', () => {
    render(page(corrections({ amendmentsError: true })));
    expect(heading()).toBe('Result corrections could not be loaded. Reload to try again.');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('starts the reason field at one line', () => {
    render(page());
    expect(hasStyle(screen.getByRole('textbox'), textAreaStyles.tall)).toBe(false);
  });

  it('sends nothing without a category and a text', async () => {
    render(page());
    await userEvent.click(screen.getByRole('button', { name: 'Request correction' }));
    expect(screen.getByText('Choose what is wrong.')).toBeTruthy();
    expect(screen.getByText('Enter a reason.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Teams' }));
    await userEvent.type(screen.getByRole('textbox'), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Request correction' }));
    expect(screen.getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('ends a player’s request on "Request sent", with line breaks as spaces', async () => {
    mocks.request.mockImplementation(receipt);
    render(page());
    await fill('Score', 'We played{Enter}a third set.');
    await waitFor(() => expect(heading()).toBe('Request sent'));
    expect(mocks.request.mock.calls[0]![0].data).toMatchObject({
      category: 'SCORE',
      reason: 'We played a third set.',
      expected_confirmation_id: BASE
    });
    expect(screen.getByText('You said the score is wrong')).toBeTruthy();
    expect(screen.getByText('“We played a third set.”')).toBeTruthy();
    expect(screen.getByText('This result stays valid')).toBeTruthy();
    expect(link('Done')).toBeTruthy();
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('takes the organizer on to enter the score', async () => {
    mocks.request.mockImplementation(receipt);
    render(page(corrections({ callerId: 'creator-id' })));
    await fill('Players', 'Wrong player.');
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: '/matches/$eventId/record',
        params: { eventId: resultProposal.event_id },
        search: {
          correctionProposalId: resultProposal.proposal_id,
          groupNumber: 1,
          amendmentId: AMENDMENT
        }
      })
    );
  });

  it('shows the open correction instead of the form after ALREADY_OPEN', async () => {
    mocks.request.mockResolvedValue({
      status: 'conflict',
      code: 'already_open',
      amendment_id: AMENDMENT
    });
    const view = render(page());
    mocks.invalidate.mockImplementation(async () => {
      view.rerender(
        page(corrections({ amendments: [amendment({ requester_id: ana, category: 'TEAMS' })] }))
      );
    });
    await fill('Score', 'Third set.');
    await waitFor(() => expect(heading()).toBe('Correction requested'));
    expect(screen.getByRole('alert').textContent).toContain('A correction is already open');
    expect(screen.getByText('Ana says the teams are wrong')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps the form and says the result changed after BASE_CONFLICT', async () => {
    mocks.request.mockResolvedValue({
      status: 'conflict',
      code: 'base_conflict',
      current_confirmation_id: BASE
    });
    render(page());
    await fill('Score', 'Third set.');
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalled());
    expect((await screen.findByRole('alert')).textContent).toContain('The official result changed');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('Third set.');
  });

  it('offers the score entry and cancel while the request waits', async () => {
    mocks.cancel.mockImplementation(receipt);
    render(
      page(
        corrections({
          callerId: 'creator-id',
          amendments: [amendment({ can_submit_candidate: true, can_cancel: true, category: null })]
        })
      )
    );
    expect(screen.getByText('Tiago asked for a correction')).toBeTruthy();
    const enter = screen.getByRole('link', { name: 'Enter corrected result' });
    expect(JSON.parse(enter.dataset['search']!)).toMatchObject({ amendmentId: AMENDMENT });
    expect(hasStyle(enter, buttonStyles.md)).toBe(false);
    expect(
      hasStyle(screen.getByRole('button', { name: 'Cancel correction' }), buttonStyles.md)
    ).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel correction' }));
    expect(mocks.cancel.mock.calls[0]![0].data).toMatchObject({ amendment_id: AMENDMENT });
  });

  it('names every change and approves the version on screen', async () => {
    mocks.review.mockImplementation(receipt);
    const view = render(page(corrections({ amendments: [review()] })));
    expect(heading()).toBe('Is this correction right?');
    expect(screen.getByText(/^Ana Martínez sent it on /)).toBeTruthy();
    expect(screen.getByText('Set 3 is added: 6–3')).toBeTruthy();
    expect(screen.getByText('Before: 6–4, 4–6, a draw')).toBeTruthy();
    expect(screen.getByText('The draw becomes your win')).toBeTruthy();
    expect(screen.getByText('Your level and the league update')).toBeTruthy();
    expect(screen.getByText(/^It confirms itself Tue/)).toBeTruthy();
    expect(screen.getByText('The current result stays valid until then.')).toBeTruthy();
    mocks.invalidate.mockImplementation(async () => {
      view.rerender(
        page(
          corrections({
            amendments: [
              review({
                can_approve: false,
                can_reject: false,
                candidate: { ...candidate, caller_decision: 'approve' }
              })
            ]
          })
        )
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'Approve correction' }));
    await waitFor(() => expect(heading()).toBe('You said yes'));
    expect(mocks.review.mock.calls[0]![0].data).toMatchObject({
      decision: 'approve',
      expected_candidate_version: 1
    });
    expect(link('Done')).toBeTruthy();
  });

  it('disputes through the sheet, then says who decides', async () => {
    mocks.review.mockImplementation(receipt);
    const view = render(page(corrections({ amendments: [review()] })));
    mocks.invalidate.mockImplementation(async () => {
      view.rerender(
        page(
          corrections({
            amendments: [review({ lifecycle: 'disputed', can_approve: false, can_reject: false })]
          })
        )
      );
    });
    await userEvent.click(screen.getByRole('button', { name: "Something's wrong" }));
    const sheet = await screen.findByRole('dialog');
    expect(sheet.textContent).toContain('This stops the correction.');
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
    await waitFor(() => expect(heading()).toBe('Dispute sent'));
    expect(mocks.review.mock.calls[0]![0].data).toMatchObject({
      decision: 'reject',
      reason_code: 'SCORE_INCORRECT'
    });
    expect(screen.getByText(/The current result stays valid until then/)).toBeTruthy();
  });

  // A plain invalidate resolves before the loaders do: the answer would close on the old data.
  it('re-reads after a command and waits for the data', async () => {
    mocks.review.mockImplementation(receipt);
    render(page(corrections({ amendments: [review()] })));
    await userEvent.click(screen.getByRole('button', { name: 'Approve correction' }));
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledWith({ sync: true }));
  });

  it('keeps the answers disabled after a slow read, until a later one lands', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      mocks.review.mockImplementation(receipt);
      mocks.invalidate.mockImplementation(() => new Promise<void>(() => undefined));
      const data = corrections({ amendments: [review()] });
      const view = render(page(data));
      const answers = () =>
        ['Approve correction', "Something's wrong"].map((name) =>
          screen.getByRole('button', { name }).getAttribute('aria-disabled')
        );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Approve correction' }));
      });
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(answers()).toEqual(['true', 'true']);
      expect(screen.getByText('Loading…')).toBeTruthy();

      // The next read, on return to the page, arrives.
      mocks.invalidate.mockImplementation(async () => {
        view.rerender(page(data, 'en', '2026-10-04T20:01:00Z'));
      });
      await act(async () => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      });
      expect(answers()).not.toContain('true');
      expect(screen.queryByText('Loading…')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds the answers over a read that landed before the command was answered', async () => {
    let answer!: () => void;
    mocks.review.mockImplementation(
      () => new Promise((resolve) => (answer = () => resolve(receipt())))
    );
    mocks.invalidate.mockRejectedValue(new Error('slow'));
    const data = corrections({ amendments: [review()] });
    const view = render(page(data));
    const approve = () => screen.getByRole('button', { name: 'Approve correction' });
    await userEvent.click(approve());
    // Started before the command was stored: newer than what was clicked on, still the old facts.
    view.rerender(page(data, 'en', '2026-10-04T20:00:05Z'));
    await act(async () => answer());
    await waitFor(() => expect(screen.getByText('Loading…')).toBeTruthy());
    expect(approve().getAttribute('aria-disabled')).toBe('true');
  });

  it('holds every admin action after a recorded decision the page cannot show yet', async () => {
    mocks.resolve.mockResolvedValue({ status: 'ok', value: {}, replayed: false });
    mocks.invalidate.mockRejectedValue(new Error('slow'));
    const disputed = review({
      lifecycle: 'disputed',
      can_approve: false,
      can_reject: false,
      can_resolve: true,
      can_cancel: true,
      can_submit_candidate: true
    });
    const data = corrections({ isAdmin: true, amendments: [disputed] });
    const view = render(page(data));
    await userEvent.click(screen.getByRole('button', { name: 'Resolve result' }));
    const sheet = within(await screen.findByRole('dialog'));
    await userEvent.click(sheet.getByRole('radio', { name: /Keep the confirmed result/ }));
    await userEvent.type(sheet.getByLabelText('Justification'), 'Checked');
    await userEvent.click(sheet.getByRole('button', { name: 'Record decision' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const state = () => [
      button('Resolve result')!.getAttribute('aria-disabled'),
      button('Cancel correction')!.getAttribute('aria-disabled'),
      screen.getByText('Replace proposed result').closest('a')!.getAttribute('aria-disabled')
    ];
    expect(state()).toEqual(['true', 'true', 'true']);
    view.rerender(page(data, 'en', '2026-10-04T20:01:00Z'));
    await waitFor(() => expect(state()).not.toContain('true'));
  });

  it('gives a viewer with nothing to answer no buttons', () => {
    render(page(corrections({ amendments: [review({ can_approve: false, can_reject: false })] })));
    expect(button('Approve correction')).toBeNull();
    expect(button("Something's wrong")).toBeNull();
    expect(link('Done')).toBeTruthy();
  });

  it('says only that an accepted correction is being applied, then that it was', () => {
    const applying = amendment({
      lifecycle: 'approved_pending_repair',
      pending_application: true,
      candidate
    });
    const view = render(page(corrections({ amendments: [applying] })));
    expect(heading()).toBe('The new result is being applied');
    expect(screen.getByText('The current result stays valid until it is applied.')).toBeTruthy();
    expect(button('Approve correction')).toBeNull();
    view.rerender(
      page(corrections({ amendments: [amendment({ lifecycle: 'applied', candidate })] }))
    );
    expect(heading()).toBe('Correction applied');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('correction route after a void', () => {
  const resolution = {
    resolution_id: resultIds[2]!,
    event_id: resultProposal.event_id,
    proposal_id: resultProposal.proposal_id,
    group_number: 1,
    resolution_kind: 'amendment' as const,
    amendment_id: AMENDMENT,
    base_confirmation_id: BASE,
    candidate_version: 1,
    decision: 'void' as const,
    confirmation_id: null,
    actor_id: ana,
    justification: 'Not played.',
    evidence_review_id: null,
    decided_at: '2026-10-04T18:20:00Z'
  };

  it('says the result is voided instead of a correction that was applied', () => {
    const view = render(page(corrections({ amendments: [review()] })));
    view.rerender(
      page(corrections({ amendments: [amendment({ lifecycle: 'applied', resolution })] }))
    );
    expect(heading()).toBe('Result voided');
    expect(screen.getByText('It counts for nobody')).toBeTruthy();
    expect(screen.queryByText('Correction applied')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

describe('correction command and admin decision', () => {
  it('offers to replace a disputed score as a secondary action', () => {
    const disputed = review({
      lifecycle: 'disputed',
      can_approve: false,
      can_reject: false,
      can_submit_candidate: true
    });
    render(page(corrections({ amendments: [disputed] })));
    const replace = screen.getByRole('link', { name: 'Replace proposed result' });
    expect(hasStyle(replace, buttonStyles.secondary)).toBe(true);
  });

  it('sends a changed note as a new command', async () => {
    mocks.review.mockResolvedValue({ status: 'error', code: 'unavailable' });
    render(page(corrections({ amendments: [review()] })));
    for (const note of ['First', 'Second']) {
      await userEvent.click(screen.getByRole('button', { name: "Something's wrong" }));
      const sheet = await screen.findByRole('dialog');
      await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
      await userEvent.type(within(sheet).getByRole('textbox'), note);
      await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
      await userEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
    const [first, second] = mocks.review.mock.calls.map((call) => call[0].data.command_id);
    expect(second).not.toBe(first);
  });

  it('keeps the request in its card, with the score and actions beside it', () => {
    const disputed = review({ lifecycle: 'disputed', can_approve: false, can_reject: false });
    render(page(corrections({ isAdmin: true, amendments: [disputed] })));
    const card = screen.getByText('Reason').closest('dl')!.parentElement!;
    expect(within(card).getByRole('heading', { name: 'Correction · Group 1' })).toBeTruthy();
    expect(within(card).queryByRole('table')).toBeNull();
    const correction = screen.getByRole('article', { name: 'Correction for group 1' });
    expect(within(correction).getByRole('table')).toBeTruthy();
    expect(card.parentElement).toBe(correction);
    expect(within(card).getByText('Corrected result disputed').querySelector('svg')).toBeTruthy();
  });

  it.each([
    ['the organizer by name', 'creator-id', /^Alex Rivera sent it on /, 'Proposed by Alex Rivera'],
    ['anybody else as an admin', 'someone', /^An admin sent it on /, 'Proposed by an admin']
  ])('names %s as the sender', (_case, sender, sent, proposed) => {
    const waiting = review({ candidate: { ...candidate, submitted_by: sender } });
    const view = render(page(corrections({ amendments: [waiting] })));
    expect(screen.getByText(sent)).toBeTruthy();
    view.rerender(
      page(
        corrections({
          amendments: [{ ...waiting, lifecycle: 'disputed', can_approve: false, can_reject: false }]
        })
      )
    );
    expect(screen.getByText(new RegExp(`^${proposed} · `))).toBeTruthy();
  });

  it('makes "Resolve result" the sticky main action and keeps the heading order', async () => {
    const disputed = review({
      lifecycle: 'disputed',
      can_approve: false,
      can_reject: false,
      can_resolve: true
    });
    render(page(corrections({ isAdmin: true, amendments: [disputed] })));
    const resolve = screen.getByRole('button', { name: 'Resolve result' });
    const done = screen.getByRole('link', { name: 'Done' });
    expect(resolve.parentElement).toBe(done.parentElement);
    expect(hasStyle(done, buttonStyles.md)).toBe(true);
    expect(link('Open correction')).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Correction · Group 1' })).toBeTruthy();
    await userEvent.click(resolve);
    const sheet = await screen.findByRole('dialog', { name: 'Resolve result' });
    expect(hasStyle(within(sheet).getByRole('textbox'), textAreaStyles.tall)).toBe(true);
  });
});
