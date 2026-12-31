/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as stylex from '@stylexjs/stylex';
import { hasStyle } from './helpers/stylex';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { awaitNewerRead, forgetAwaitedReads } from '../src/features/matches/awaiting-result-read';
import type {
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultProposal,
  ResultRejectionReason
} from '../src/features/matches/match-result-model';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { createI18n } from '../src/i18n/config';
import { resultProposal, resultIds } from './helpers/match-result-fixtures';
import { makeMatchDetail } from './helpers/match-fixtures';

type ReviewMutation = (options: {
  data: {
    proposal_id: string;
    expected_version: number;
    decision: 'approve' | 'reject';
    reason_code: ResultRejectionReason | null;
    reason_note: string | null;
    request_id: string;
  };
}) => Promise<ResultCommandResponse<ResultCommandReceipt>>;

const mocks = vi.hoisted(() => ({
  review: vi.fn<ReviewMutation>(),
  ratings: vi.fn<() => Promise<unknown>>(),
  request: vi.fn<() => Promise<unknown>>()
}));

vi.mock('../src/features/player/rating.functions', () => ({
  getMatchEventRatingChanges: mocks.ratings
}));
vi.mock('../src/features/matches/result-amendment.functions', () => ({
  requestResultAmendment: mocks.request
}));

vi.mock('../src/features/matches/match-result.functions', () => ({
  reviewMatchEventResult: mocks.review
}));
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => null,
  Link: ({
    children,
    className,
    disabled
  }: {
    children: ReactNode;
    className?: string;
    disabled?: boolean;
  }) => (
    <a href="/matches" className={className} aria-disabled={disabled || undefined}>
      {children}
    </a>
  )
}));

import { controlStyles } from '../src/components/ui/control.styles';
import { StatusBadge } from '../src/components/ui/StatusBadge/StatusBadge';
import { styles as buttonStyles } from '../src/components/ui/Button/button.styles';
import type { ResultCorrectionsData } from '../src/features/matches/MatchResultCorrections';
import { MatchResultDetail } from '../src/features/matches/MatchResultDetail';
import { MatchResultReview } from '../src/features/matches/MatchResultReview';
import { matchResultReviewStyles } from '../src/features/matches/match-result.styles';
import type { ResultAmendment } from '../src/features/matches/result-amendment-model';

function makeProposal(overrides: Record<string, unknown> = {}): ResultProposal {
  const proposal = parseResultProposals([{ ...resultProposal, ...overrides }])?.[0];
  if (!proposal) throw new Error('Invalid review fixture');
  return proposal;
}

function receipt(
  status: ResultProposal['status'] = 'pending'
): ResultCommandResponse<ResultCommandReceipt> {
  return {
    status: 'ok',
    replayed: false,
    value: {
      proposal_id: resultProposal.proposal_id,
      version: 1,
      status,
      confirmation_id: status === 'confirmed' ? resultIds[3]! : null,
      review_deadline_at: resultProposal.review_deadline_at,
      request_id: resultIds[2]!
    }
  };
}

function mount(
  proposal = makeProposal(),
  onRefresh = vi.fn<() => void>(),
  asOf = resultProposal.submitted_at
) {
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <MatchResultReview
        eventId={proposal.event_id}
        proposal={proposal}
        timezone="UTC"
        asOf={asOf}
        onRefresh={onRefresh}
      />
    </I18nextProvider>
  );
}

function makeVersionTwoProposal(): ResultProposal {
  const versionTwo = parseResultProposals([
    {
      ...resultProposal,
      version: 2,
      submitted_at: '2026-10-01T12:00:00.000Z',
      review_deadline_at: '2026-10-03T12:00:00.000Z',
      version_timeline: [
        {
          version: 1,
          status: 'superseded',
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: '2026-10-01T10:00:00.000Z',
          review_deadline_at: '2026-10-03T10:00:00.000Z',
          decisions: [],
          confirmation_id: null
        },
        {
          version: 2,
          status: 'pending',
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: '2026-10-01T12:00:00.000Z',
          review_deadline_at: '2026-10-03T12:00:00.000Z',
          decisions: [],
          confirmation_id: null
        }
      ]
    }
  ])?.[0];
  if (!versionTwo) throw new Error('Invalid version-two review fixture');
  return versionTwo;
}

afterEach(() => {
  cleanup();
  forgetAwaitedReads();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('result lifecycle review UI', () => {
  it('puts the actions of the waiting group in the shared sticky bar with its helper', async () => {
    mocks.review.mockResolvedValue(receipt());
    const slot = document.body.appendChild(document.createElement('div'));
    const proposal = makeProposal({ can_approve: true, can_reject: true });
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={proposal.event_id}
          proposal={proposal}
          timezone="UTC"
          asOf={resultProposal.submitted_at}
          actionSlot={slot}
          callerId={resultIds[2]}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(slot.textContent).toContain('It confirms itself Sat 3 Oct, 12:00.');
    const bar = slot.querySelector<HTMLElement>('[data-match-action-bar]');
    if (!bar) throw new Error('Missing sticky action bar');
    const buttons = within(bar).getAllByRole('button');
    expect(buttons.map((item) => item.textContent)).toEqual([
      'Approve result',
      "Something's wrong"
    ]);
    // The bar is a column: the card row's flex basis would turn into a 160px height there.
    for (const button of buttons)
      expect(hasStyle(button, matchResultReviewStyles.action)).toBe(false);
    // Frame tsb3z: a large first action above a medium second one.
    expect(buttons.map((button) => hasStyle(button, buttonStyles.md))).toEqual([false, true]);
    expect(
      within(screen.getByRole('article', { name: /Group/ })).queryByRole('button', {
        name: 'Approve'
      })
    ).toBeNull();
    await userEvent.click(buttons[0]!);
    expect(await screen.findByText(/Your yes is saved\. The result still waits/)).toBeTruthy();
    expect(mocks.review).toHaveBeenCalledTimes(1);
    slot.remove();
  });

  it('sizes both actions as a wrapping row only inside the card', () => {
    mount(makeProposal({ can_approve: true, can_reject: true }));

    for (const name of ['Approve result', "Something's wrong"])
      expect(hasStyle(screen.getByRole('button', { name }), matchResultReviewStyles.action)).toBe(
        true
      );
  });

  it('renders no sticky bar when the caller has neither review capability', () => {
    const slot = document.body.appendChild(document.createElement('div'));
    const proposal = makeProposal({ can_approve: false, can_reject: false });
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={proposal.event_id}
          proposal={proposal}
          timezone="UTC"
          asOf={resultProposal.submitted_at}
          actionSlot={slot}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(slot.querySelector('[data-match-action-bar]')).toBeNull();
    slot.remove();
  });

  it('renders only SQL-authorized actions and records approval once per version', async () => {
    const onRefresh = vi.fn<() => void>();
    mocks.review.mockResolvedValue(receipt());
    mount(makeProposal({ can_approve: true, can_reject: false }), onRefresh);

    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));
    expect(await screen.findByText(/Your yes is saved\. The result still waits/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.review.mock.calls[0]?.[0].data).toEqual({
      proposal_id: resultProposal.proposal_id,
      expected_version: 1,
      decision: 'approve',
      reason_code: null,
      reason_note: null,
      request_id: expect.any(String)
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('hides both decisions when SQL returns neither review capability', () => {
    mount(makeProposal({ can_approve: false, can_reject: false }));

    expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
    expect(
      screen.getByText('Player sent the result. It confirms itself Sat 3 Oct, 12:00.')
    ).toBeTruthy();
  });

  it('shows a confirmed card as its score alone, with no third set claimed and no actions', () => {
    mount(
      makeProposal({
        status: 'confirmed',
        rating_effective: false,
        received_team_coverage_count: 1,
        team_b_approval_count: 1,
        confirmation: {
          confirmation_id: resultIds[3]!,
          source: 'MANUAL',
          confirmed_at: '2026-10-01T12:00:01Z',
          effective_at: '2026-10-01T12:00:01Z',
          actor_id: resultIds[2]!
        },
        version_timeline: [
          {
            version: 1,
            status: 'confirmed',
            submitted_by: resultIds[0]!,
            submitted_by_name: 'Player',
            submitted_at: resultProposal.submitted_at,
            review_deadline_at: resultProposal.review_deadline_at,
            decisions: [],
            confirmation_id: resultIds[3]!
          }
        ]
      })
    );

    expect(screen.getByRole('article').getAttribute('data-result-status')).toBe('confirmed');
    expect(screen.queryByText(/third set/i)).toBeNull();
    expect(screen.queryByText(/confirms itself/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
  });

  it('shows the score, the deadline and the eligible actions in the card', () => {
    mount(makeProposal({ can_approve: true, can_reject: true }));

    expect(screen.getByRole('table', { name: 'Set scores' })).toBeTruthy();
    expect(screen.getByText('It confirms itself Sat 3 Oct, 12:00.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve result' })).toBeTruthy();
    expect(screen.getByRole('button', { name: "Something's wrong" })).toBeTruthy();
  });

  it('keeps the deadline anchored to asOf when the device wall clock jumps', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(resultProposal.submitted_at));
    mount(makeProposal());

    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    vi.setSystemTime(new Date('2036-10-01T12:00:00.000Z'));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));

    expect(screen.getByText(/It confirms itself Sat 3 Oct, 12:00/)).toBeTruthy();
  });

  it('says the result is being confirmed at the deadline, and waits again for a new version', async () => {
    vi.useFakeTimers();
    const asOf = '2026-10-03T09:30:00.000Z';
    vi.setSystemTime(new Date(asOf));
    const firstVersion = makeProposal({
      submitted_at: '2026-10-01T10:00:00.000Z',
      review_deadline_at: '2026-10-03T10:00:00.000Z',
      version_timeline: [
        {
          ...resultProposal.version_timeline[0],
          submitted_at: '2026-10-01T10:00:00.000Z',
          review_deadline_at: '2026-10-03T10:00:00.000Z'
        }
      ]
    });
    const view = mount(firstVersion, vi.fn<() => void>(), asOf);
    await act(async () => vi.advanceTimersByTimeAsync(60 * 60 * 1000));
    expect(screen.getByText(/It is being confirmed/)).toBeTruthy();

    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={firstVersion.event_id}
          proposal={makeVersionTwoProposal()}
          timezone="UTC"
          asOf={asOf}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(screen.getByText(/It confirms itself Sat 3 Oct, 12:00/)).toBeTruthy();
  });

  it('preserves approval announcement after authoritative status becomes confirmed', async () => {
    mocks.review.mockResolvedValue(receipt('confirmed'));
    const initial = makeProposal({ can_approve: true });
    const view = mount(initial);

    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));
    expect(await screen.findByText(/Your yes is saved and the result is confirmed/)).toBeTruthy();

    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={initial.event_id}
          proposal={makeProposal({
            status: 'confirmed',
            can_approve: false,
            team_b_approval_count: 1,
            received_team_coverage_count: 1,
            version_timeline: [
              {
                version: 1,
                submitted_by: resultIds[0]!,
                submitted_by_name: 'Player',
                submitted_at: resultProposal.submitted_at,
                review_deadline_at: resultProposal.review_deadline_at,
                status: 'confirmed',
                confirmation_id: resultIds[3]!,
                decisions: []
              }
            ],
            confirmation: {
              confirmation_id: resultIds[3]!,
              source: 'MANUAL',
              confirmed_at: '2026-10-02T12:00:00.000Z',
              effective_at: '2026-10-02T12:00:00.000Z',
              actor_id: resultIds[2]!
            }
          })}
          timezone="UTC"
          asOf={resultProposal.submitted_at}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );

    expect(screen.getByRole('status').textContent).toMatch(
      /Your yes is saved and the result is confirmed/
    );
  });

  it('preserves rejection announcement after proposal becomes disputed', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    const initial = makeProposal({ can_reject: true });
    const view = mount(initial);
    await userEvent.click(screen.getByRole('button', { name: "Something's wrong" }));
    const dialog = await screen.findByRole('dialog', { name: "What's wrong?" });
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Score' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send dispute' }));
    expect(await screen.findByText(/Result disputed/)).toBeTruthy();

    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={initial.event_id}
          proposal={makeProposal({
            status: 'disputed',
            can_reject: false,
            dispute_evidence: {
              rejector_id: resultIds[1]!,
              rejector_name: 'Player',
              reason_code: 'SCORE_INCORRECT',
              reason_note: null,
              decided_at: resultProposal.submitted_at
            },
            version_timeline: [
              {
                version: 1,
                submitted_by: resultIds[0]!,
                submitted_by_name: 'Player',
                submitted_at: resultProposal.submitted_at,
                review_deadline_at: resultProposal.review_deadline_at,
                confirmation_id: null,
                status: 'disputed',
                decisions: [
                  {
                    reviewer_id: resultIds[1]!,
                    reviewer_name: 'Player',
                    decision: 'reject',
                    reason_code: 'SCORE_INCORRECT',
                    reason_note: null,
                    decided_at: resultProposal.submitted_at
                  }
                ]
              }
            ]
          })}
          timezone="UTC"
          asOf={resultProposal.submitted_at}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('status').textContent).toMatch(/Result disputed/);
  });

  it('preserves recorded feedback across correction, then replaces it after a new action', async () => {
    mocks.review
      .mockResolvedValueOnce(receipt('disputed'))
      .mockResolvedValueOnce(receipt('pending'));
    const initial = makeProposal({ can_reject: true });
    const view = mount(initial);
    await userEvent.click(screen.getByRole('button', { name: "Something's wrong" }));
    const dialog = await screen.findByRole('dialog', { name: "What's wrong?" });
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Score' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send dispute' }));
    expect(await screen.findByText(/Result disputed/)).toBeTruthy();

    const correction = {
      ...makeVersionTwoProposal(),
      can_approve: true,
      version_timeline: [
        {
          version: 1,
          status: 'superseded' as const,
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: resultProposal.submitted_at,
          review_deadline_at: resultProposal.review_deadline_at,
          decisions: [
            {
              reviewer_id: resultIds[1]!,
              reviewer_name: 'Player',
              decision: 'reject' as const,
              reason_code: 'SCORE_INCORRECT' as const,
              reason_note: null,
              decided_at: resultProposal.submitted_at
            }
          ],
          confirmation_id: null
        },
        {
          version: 2,
          status: 'pending' as const,
          submitted_by: resultIds[0]!,
          submitted_by_name: 'Player',
          submitted_at: '2026-10-01T12:00:00.000Z',
          review_deadline_at: '2026-10-03T12:00:00.000Z',
          decisions: [],
          confirmation_id: null
        }
      ]
    };
    view.rerender(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={initial.event_id}
          proposal={correction}
          timezone="UTC"
          asOf={resultProposal.submitted_at}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('status').textContent).toMatch(/Result disputed/);

    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));
    expect(await screen.findByText(/Your yes is saved\. The result still waits/)).toBeTruthy();
    expect(screen.queryByText(/Result disputed/)).toBeNull();
  });

  it('opens a named rejection dialog, validates Other, submits note, and returns focus', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    mount(makeProposal({ can_reject: true }));

    const reject = screen.getByRole('button', { name: "Something's wrong" });
    await userEvent.click(reject);
    const dialog = await screen.findByRole('dialog', { name: "What's wrong?" });
    const other = within(dialog).getByRole('radio', { name: 'Other' });
    // Disputing is a normal right, so sending is not styled as destructive.
    expect(
      hasStyle(
        within(dialog).getByRole('button', { name: 'Send dispute' }),
        buttonStyles.destructiveSolid
      )
    ).toBe(false);
    expect(other).toBeTruthy();

    await userEvent.click(other);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send dispute' }));
    const note = within(dialog).getByRole('textbox', { name: 'What happened?' });
    expect(note.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByText('Add a note when selecting Other.')).toBeTruthy();
    expect(document.activeElement).toBe(note);

    await userEvent.type(note, 'The match was stopped before play.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send dispute' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.review).toHaveBeenCalledWith({
      data: {
        proposal_id: resultProposal.proposal_id,
        expected_version: 1,
        decision: 'reject',
        reason_code: 'OTHER',
        reason_note: 'The match was stopped before play.',
        request_id: expect.any(String)
      }
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('article', { name: 'Group 1' }))
    );
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
  });

  it('supports Escape close and restores focus to the action that opened the dialog', async () => {
    mount(makeProposal({ can_reject: true }));
    const reject = screen.getByRole('button', { name: "Something's wrong" });

    await userEvent.click(reject);
    expect(await screen.findByRole('dialog', { name: "What's wrong?" })).toBeTruthy();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(reject);
  });

  it('does not submit a second command while the first request is pending', async () => {
    let resolve!: (value: ResultCommandResponse<ResultCommandReceipt>) => void;
    mocks.review.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    mount(makeProposal({ can_approve: true }));

    const approve = screen.getByRole('button', { name: 'Approve result' });
    await userEvent.click(approve);
    expect(
      screen.getByRole('button', { name: 'Recording approval…' }).getAttribute('aria-disabled')
    ).toBe('true');
    expect(mocks.review).toHaveBeenCalledTimes(1);
    await act(async () => resolve(receipt()));
  });

  describe('Ranked blocked state', () => {
    const blocked = { reason: 'membership', user_ids: [resultIds[2]] };

    it('explains who is ineligible, hides approval and offers the correction to the organizer', () => {
      mount(
        makeProposal({
          ranked_blocked: blocked,
          can_correct: true,
          can_approve: false,
          can_reject: true
        })
      );
      const notice = screen.getByRole('region', { name: "Can't count as Ranked yet" });
      expect(notice.textContent).toContain('were not active community members');
      const link = within(notice).getByRole('link', { name: 'Correct result' });
      // The blocked card is a column, so a row flex basis would stretch the link to 160px tall.
      expect(hasStyle(link, matchResultReviewStyles.correctionAction)).toBe(false);
      expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    });

    it('tells other participants who must resolve it, without a correction link', () => {
      mount(makeProposal({ ranked_blocked: { reason: 'out_of_period', user_ids: [] } }));
      const notice = screen.getByRole('region', { name: "Can't count as Ranked yet" });
      expect(notice.textContent).toContain('outside the League period');
      expect(notice.textContent).toContain('organizer or a community Admin');
      expect(within(notice).queryByRole('link')).toBeNull();
    });

    it('offers the organizer the correction in the card', () => {
      mount(makeProposal({ ranked_blocked: blocked, can_correct: true }));
      const notice = screen.getByRole('region', { name: "Can't count as Ranked yet" });
      expect(within(notice).getByRole('link', { name: 'Correct result' })).toBeTruthy();
    });

    it('renders nothing for an eligible proposal', () => {
      mount();
      expect(screen.queryByRole('region', { name: "Can't count as Ranked yet" })).toBeNull();
    });

    it('is translated in pt-BR and es', () => {
      const proposal = makeProposal({ ranked_blocked: blocked, can_correct: true });
      for (const [locale, title] of [
        ['pt-BR', 'Ainda não pode valer como Ranqueado'],
        ['es', 'Aún no puede contar como Clasificatorio']
      ] as const) {
        const view = render(
          <I18nextProvider i18n={createI18n(locale)}>
            <MatchResultReview
              eventId={proposal.event_id}
              proposal={proposal}
              timezone="UTC"
              asOf={resultProposal.submitted_at}
              onRefresh={vi.fn<() => void>()}
            />
          </I18nextProvider>
        );
        expect(screen.getByRole('region', { name: title })).toBeTruthy();
        view.unmount();
      }
    });
  });

  it('withholds approve and reject while a stale proposal waits for a refresh', async () => {
    const onRefresh = vi.fn<() => void>();
    mocks.review.mockResolvedValue({
      status: 'conflict',
      code: 'stale_version',
      current_version: 2,
      current_status: 'pending'
    });
    mount(makeProposal({ can_approve: true, can_reject: true }), onRefresh);

    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload latest result and roster' })).toBeTruthy();
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
});

const [ana, carlos, pedro, lucia] = [resultIds[0]!, resultIds[1]!, resultIds[2]!, resultIds[3]!];
const people = (ids: string[], names: (string | null)[]) =>
  ids.map((user_id, index) => ({ user_id, display_name: names[index]!, is_provisional: false }));
const sets = [
  { position: 1, team_a_games: 6, team_b_games: 4, completed: true },
  { position: 2, team_a_games: 4, team_b_games: 6, completed: true }
];

/** Ana Ruiz sent a draw with Carlos, against Pedro and Lucia. */
function waiting(overrides: Record<string, unknown> = {}): ResultProposal {
  const sentBy = 'submitted_by_name' in overrides ? overrides.submitted_by_name : 'Ana Ruiz';
  return makeProposal({
    teams: {
      team_a: people([ana, carlos], ['Ana Ruiz', 'Carlos Díaz']),
      team_b: people([pedro, lucia], ['Pedro López', 'Lucia Gil'])
    },
    sets,
    classification: 'draw',
    rating_effective: true,
    submitted_by_name: sentBy,
    version_timeline: [{ ...resultProposal.version_timeline[0]!, submitted_by_name: sentBy }],
    ...overrides
  });
}

/** Confirmed by Pedro's yes. */
function confirmed(overrides: Record<string, unknown> = {}): ResultProposal {
  const at = '2026-10-01T13:00:00Z';
  return waiting({
    status: 'confirmed',
    received_team_coverage_count: 1,
    team_b_approval_count: 1,
    caller_decision: 'approve',
    confirmation: {
      confirmation_id: resultIds[3]!,
      source: 'MANUAL',
      confirmed_at: at,
      effective_at: at,
      actor_id: pedro
    },
    version_timeline: [
      {
        ...resultProposal.version_timeline[0]!,
        submitted_by_name: 'Ana Ruiz',
        status: 'confirmed',
        confirmation_id: resultIds[3]!,
        decisions: [
          {
            reviewer_id: pedro,
            reviewer_name: 'Pedro López',
            decision: 'approve',
            reason_code: null,
            reason_note: null,
            decided_at: at
          }
        ]
      }
    ],
    ...overrides
  });
}

type MatchOverrides = Parameters<typeof makeMatchDetail>[0];

function detail(
  proposal: ResultProposal,
  callerId: string,
  match: MatchOverrides = {},
  language: 'en' | 'es' | 'pt-BR' = 'en',
  corrections: Partial<ResultCorrectionsData> = {},
  settled?: 'uphold' | 'void'
) {
  return (
    <I18nextProvider i18n={createI18n(language)}>
      <MatchResultDetail
        event={makeMatchDetail({
          event_id: proposal.event_id,
          venue_name: 'Central Courts',
          timezone: 'UTC',
          event_type: 'competitive',
          competition_status: 'ranked',
          league_name: 'Autumn League',
          creator_id: ana,
          is_past: true,
          as_of: '2026-10-01T12:00:00Z',
          result_summary: { ...makeMatchDetail().result_summary, expected_group_count: 1 },
          ...match
        })}
        proposals={[proposal]}
        canRecord={false}
        onRefresh={vi.fn<() => void>()}
        settled={settled}
        corrections={{
          amendments: [],
          amendmentsError: false,
          isAdmin: false,
          callerId,
          ...corrections
        }}
      />
    </I18nextProvider>
  );
}

const h1 = () => screen.getByRole('heading', { level: 1 }).textContent;
const button = (name: string) => screen.queryByRole('button', { name });
const actions = ['Approve result', "Something's wrong"];

describe('check result screen (sLXK7)', () => {
  it('asks the question with the score, sender, meaning, deadline and helper', () => {
    render(detail(waiting({ can_approve: true, can_reject: true }), pedro));

    expect(h1()).toBe('Is this score right?');
    expect(screen.getByText('Ana Ruiz sent it on Thu 1 Oct, 12:00.')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Set scores' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('Pending')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What this means' })).toBeTruthy();
    expect(screen.getByText('It counts as a draw')).toBeTruthy();
    expect(screen.getByText('It confirms itself Sat 12:00')).toBeTruthy();
    expect(screen.getByText('Unless someone disputes it first')).toBeTruthy();
    expect(screen.getByText('One yes from you or Lucia confirms it.')).toBeTruthy();
    for (const name of actions) expect(button(name)).toBeTruthy();
    expect(screen.queryByText(/You won/)).toBeNull();
  });

  it('says both pairs must answer when the sender did not play, and names no missing sender', () => {
    render(
      detail(
        waiting({
          can_approve: true,
          can_reject: true,
          submitted_by: resultIds[0]!.replace(/.$/, '9'),
          submitted_by_name: null,
          required_team_coverage_count: 2,
          version_timeline: [
            {
              ...resultProposal.version_timeline[0]!,
              submitted_by: resultIds[0]!.replace(/.$/, '9'),
              submitted_by_name: null
            }
          ]
        }),
        pedro
      )
    );

    expect(screen.getByText('One yes from each pair confirms it.')).toBeTruthy();
    expect(screen.getByText('A player sent it on Thu 1 Oct, 12:00.')).toBeTruthy();
  });

  it('gives the sender partner only the dispute, and keeps the map in closed details', () => {
    render(detail(waiting({ can_reject: true }), carlos));

    expect(h1()).toBe('Is this score right?');
    expect(button('Approve result')).toBeNull();
    expect(button("Something's wrong")).toBeTruthy();
    const trigger = screen.getByRole('button', { name: 'Match details' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(trigger.parentElement!).getByRole('link', { hidden: true, name: 'Open map ↗' })
    ).toBeTruthy();
  });

  it('links an organizer who can correct to the correction', () => {
    render(detail(waiting({ can_approve: true, can_correct: true }), pedro));
    expect(screen.getByRole('link', { name: 'Correct result' })).toBeTruthy();
  });

  it('offers no approval for a blocked ranked result and promises no confirmation', () => {
    render(
      detail(
        waiting({ can_reject: true, ranked_blocked: { reason: 'out_of_period', user_ids: [] } }),
        pedro
      )
    );
    expect(
      screen.getByRole('heading', { level: 2, name: "Can't count as Ranked yet" })
    ).toBeTruthy();
    expect(button('Approve result')).toBeNull();
    expect(screen.queryByText(/It confirms itself/)).toBeNull();
  });

  it('says the result is being confirmed once the deadline passed, without actions', () => {
    render(
      detail(waiting({ can_approve: true, can_reject: true }), pedro, {
        as_of: resultProposal.review_deadline_at
      })
    );
    expect(h1()).toBe('It is being confirmed');
    for (const name of actions) expect(button(name)).toBeNull();
    expect(screen.queryByRole('meter')).toBeNull();
  });

  it('keeps the message while offline and lets the answer be tried again', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(detail(waiting({ can_approve: true }), pedro));
    expect(screen.getByText(/You’re offline/)).toBeTruthy();
    expect(button('Approve result')).toBeNull();
    online.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(button('Approve result')).toBeTruthy();
    online.mockRestore();
  });

  it('says the score changed, shows the new one and asks again', async () => {
    mocks.review.mockResolvedValue({
      status: 'conflict',
      code: 'stale_version',
      current_version: 2,
      current_status: 'pending'
    });
    const view = render(detail(waiting({ can_approve: true }), pedro));
    await userEvent.click(button('Approve result')!);
    expect(await screen.findByText('The score changed')).toBeTruthy();
    expect(button('Approve result')).toBeNull();

    const current = waiting({ can_approve: true });
    const entry = current.version_timeline[0]!;
    const next: ResultProposal = {
      ...current,
      version: 2,
      version_timeline: [
        { ...entry, status: 'superseded' },
        { ...entry, version: 2 }
      ]
    };
    view.rerender(detail(next, pedro));
    expect(screen.getByText('The score changed')).toBeTruthy();
    expect(button('Approve result')).toBeTruthy();
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
});

describe('sent result screen (alZmm, JXjNs)', () => {
  it.each([
    ['a ranked match', {}, 'No level or league changes'],
    ['an unranked one', { competition_status: 'unranked' }, 'No level changes'],
    ['a friendly', { event_type: 'friendly' }, null]
  ] as const)('names what can change for %s', (_name, match, line) => {
    render(detail(waiting(), ana, match));

    expect(h1()).toBe('Result sent');
    expect(screen.getByText('It confirms itself Sat 3 Oct, 12:00.')).toBeTruthy();
    expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('0 of 48 hours');
    expect(screen.getByText('Nothing counts yet')).toBeTruthy();
    expect(screen.queryByText(/^No level/)?.textContent ?? null).toBe(line);
    expect(screen.getByText('Then a community admin decides')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull();
  });

  it('reads an unfinished set as "Not finished", not as still being played', () => {
    render(
      detail(
        waiting({
          sets: [sets[0], { position: 2, team_a_games: 3, team_b_games: 2, completed: false }],
          classification: 'incomplete',
          rating_effective: false
        }),
        pedro
      )
    );
    expect(screen.getByRole('table').textContent).toContain('Not finished');
    expect(screen.queryByText(/In progress/)).toBeNull();
  });

  it('leaves the second line out for an incomplete result', () => {
    render(
      detail(
        waiting({ sets: [sets[0]], classification: 'incomplete', rating_effective: false }),
        ana
      )
    );
    expect(screen.queryByText(/^No level/)).toBeNull();
  });

  it('counts the hours left in the last day', () => {
    render(detail(waiting(), ana, { as_of: '2026-10-02T18:00:00Z' }));
    expect(h1()).toBe('18 hours left');
    expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('30 of 48 hours');
  });

  it('names the sender for somebody else, who is asked nothing', () => {
    const view = render(detail(waiting(), carlos));
    expect(screen.getByText(/^Ana sent the result\./)).toBeTruthy();
    view.unmount();
    render(detail(waiting({ submitted_by_name: null }), resultIds[0]!.replace(/.$/, '8')));
    expect(screen.getByText(/^A player sent the result\./)).toBeTruthy();
    for (const name of actions) expect(button(name)).toBeNull();
  });
});

describe('after the approval (DsXAh, pSEXy)', () => {
  const change = (applied_delta: number) => ({
    status: 'ok',
    value: {
      revision: 0,
      match_event_id: resultProposal.event_id,
      groups: [
        {
          game_group_number: 1,
          players: [{ user_id: pedro, after_display_level: 3.81, applied_delta }]
        }
      ]
    }
  });
  const ask = () => waiting({ can_approve: true, can_reject: true });

  it('ends on "Result confirmed", announced and focused, then fills in the official level', async () => {
    mocks.review.mockResolvedValue(receipt('confirmed'));
    mocks.ratings.mockResolvedValue({
      status: 'ok',
      value: { revision: 0, match_event_id: resultProposal.event_id, groups: [] }
    });
    const view = render(detail(ask(), pedro));
    await userEvent.click(button('Approve result')!);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Result confirmed' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('status').textContent).toBe('Result confirmed');
    expect(screen.getByText('Confirmed')).toBeTruthy();
    view.rerender(detail(confirmed(), pedro));
    expect(screen.getByText('You approved it')).toBeTruthy();
    expect(screen.getByText('Thu 1 Oct, 13:00')).toBeTruthy();
    expect(screen.getByText('Autumn League adds a draw')).toBeTruthy();
    expect(screen.getByText('Your level updates soon')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Request a correction' })).toBeTruthy();

    mocks.ratings.mockResolvedValue(change(-0.01));
    view.rerender(detail(confirmed(), pedro, { as_of: '2026-10-01T13:01:00Z' }));
    expect(await screen.findByText('Your level is now 3.81')).toBeTruthy();
    expect(screen.getByText('−0.01')).toBeTruthy();

    await userEvent.click(button('Done')!);
    expect(h1()).toBe('Match');
    expect(document.activeElement).toBe(screen.getByRole('article', { name: 'Group 1' }));
  });

  it('has no level row for a friendly', async () => {
    mocks.review.mockResolvedValue(receipt('confirmed'));
    const friendly = waiting({ can_approve: true, rating_effective: false });
    const view = render(detail(friendly, pedro, { event_type: 'friendly' }));
    await userEvent.click(button('Approve result')!);
    view.rerender(
      detail(confirmed({ rating_effective: false }), pedro, { event_type: 'friendly' })
    );
    expect(screen.getByText('It goes in your match history')).toBeTruthy();
    expect(screen.queryByText(/Your level/)).toBeNull();
    expect(mocks.ratings).not.toHaveBeenCalled();
  });

  it('says the other pair still has to answer until the server confirms', async () => {
    mocks.review.mockResolvedValue(receipt('pending'));
    render(detail(ask(), pedro));
    await userEvent.click(button('Approve result')!);

    expect(await screen.findByRole('heading', { level: 1, name: 'You said yes' })).toBeTruthy();
    expect(screen.getByText('The other pair still has to answer.')).toBeTruthy();
    expect(screen.getByText('Nothing counts yet')).toBeTruthy();
    expect(screen.queryByText('Result confirmed')).toBeNull();
    for (const name of actions) expect(button(name)).toBeNull();
  });

  it('shows what the viewer answered on a later visit, without actions or focus', () => {
    render(detail(waiting({ caller_decision: 'approve', can_reject: true }), pedro));
    expect(h1()).toBe('You said yes');
    expect(document.activeElement).toBe(document.body);
    for (const name of actions) expect(button(name)).toBeNull();
    expect(button('Done')).toBeTruthy();
  });

  it('reads the same in pt-BR and es', () => {
    for (const [language, heading] of [
      ['pt-BR', 'Este placar está certo?'],
      ['es', '¿Es correcto este marcador?']
    ] as const) {
      const view = render(detail(ask(), pedro, {}, language));
      expect(h1()).toBe(heading);
      view.unmount();
    }
  });
});

describe('disputing (H6VcqC, Y0p4Wr, kLPas)', () => {
  const dispute = {
    rejector_id: pedro,
    rejector_name: 'Pedro Marin',
    reason_code: 'SCORE_INCORRECT' as const,
    reason_note: 'We also played a third set.',
    decided_at: '2026-10-01T13:00:00Z'
  };
  const disputed = (overrides: Record<string, unknown> = {}) => {
    const base = waiting();
    return {
      ...base,
      status: 'disputed' as const,
      dispute_evidence: dispute,
      ...overrides
    } as ResultProposal;
  };
  const resolved = {
    resolution_id: resultIds[3]!,
    event_id: resultProposal.event_id,
    proposal_id: resultProposal.proposal_id,
    group_number: 1,
    resolution_kind: 'first_confirmation' as const,
    amendment_id: null,
    base_confirmation_id: null,
    candidate_version: 1,
    decision: 'void' as const,
    confirmation_id: null,
    actor_id: resultIds[0]!,
    justification: 'Not played.',
    evidence_review_id: null,
    decided_at: '2026-10-02T18:20:00Z'
  };
  function settled(
    proposal: ResultProposal,
    callerId: string,
    corrections: Partial<ResultCorrectionsData> = {},
    match: Parameters<typeof detail>[2] = {}
  ) {
    return detail(proposal, callerId, match, 'en', corrections);
  }
  const open = async () => {
    await userEvent.click(button("Something's wrong")!);
    return screen.findByRole('dialog', { name: "What's wrong?" });
  };

  it('offers seven reasons, names the score and sender, and says what a dispute does', async () => {
    render(detail(waiting({ can_reject: true }), pedro));
    const sheet = await open();
    expect(
      within(sheet)
        .getAllByRole('radio')
        .map((radio) => radio.textContent)
    ).toEqual(['Score', 'Teams', 'Players', 'Group', 'Match type', "It wasn't played", 'Other']);
    expect(within(sheet).getByText(/^Pick the main problem with .+ from Ana\.$/)).toBeTruthy();
    expect(within(sheet).getByText(/no level changes until then/)).toBeTruthy();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
    expect(within(sheet).getByText('Choose a reason.')).toBeTruthy();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
    expect(within(sheet).getByRole('textbox', { name: 'What should the score say?' })).toBeTruthy();
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it('leaves levels out for a friendly', async () => {
    render(detail(waiting({ can_reject: true }), pedro, { event_type: 'friendly' }));
    const sheet = await open();
    expect(
      within(sheet).getByText('This pauses the result. A community admin decides.')
    ).toBeTruthy();
    expect(within(sheet).queryByText(/level/)).toBeNull();
  });

  it('sends line breaks as spaces and ends on "Dispute sent" with what happens next', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    const view = render(detail(waiting({ can_reject: true }), pedro));
    const sheet = await open();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
    await userEvent.type(within(sheet).getByRole('textbox'), 'Third set{Enter}{Enter}6–3 to us 🎾');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
    expect(mocks.review.mock.calls[0]![0].data.reason_note).toBe('Third set 6–3 to us 🎾');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Dispute sent' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    view.rerender(detail(disputed(), pedro));
    expect(screen.getByText('Nothing counts until a community admin decides.')).toBeTruthy();
    expect(screen.getByText('Disputed')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What happens next' })).toBeTruthy();
    expect(screen.getByText('You said the score is wrong')).toBeTruthy();
    expect(screen.getByText('“We also played a third set.”')).toBeTruthy();
    expect(screen.getByText("Saturday's deadline is off")).toBeTruthy();
    expect(screen.getByText('They keep, correct or void the result')).toBeTruthy();
    await userEvent.click(button('Done')!);
    expect(h1()).toBe('Match');
  });

  it('shows everybody else who disputed on a later visit, with an old reason too', () => {
    render(
      detail(
        disputed({
          dispute_evidence: { ...dispute, reason_code: 'CLASSIFICATION_INCORRECT' }
        }),
        ana
      )
    );
    expect(h1()).toBe('Result disputed');
    expect(screen.getByText('Pedro says the outcome is wrong')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Settle dispute' })).toBeNull();
  });

  it('gives an admin one "Settle dispute" entry and an organizer the correction', () => {
    const admin = render(settled(disputed({ can_correct: true }), ana, { isAdmin: true }));
    expect(screen.getAllByRole('link', { name: 'Settle dispute' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Correct result' })).toBeNull();
    admin.unmount();
    const failed = render(settled(disputed(), ana, { isAdmin: true, amendmentsError: true }));
    expect(screen.queryByRole('link', { name: 'Settle dispute' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('could not be loaded');
    failed.unmount();
    render(settled(disputed({ can_correct: true }), ana));
    expect(screen.queryByRole('link', { name: 'Settle dispute' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Correct result' })).toBeTruthy();
  });

  it('shows a voided result, without a winner or anything to settle', async () => {
    render(settled(disputed(), pedro, { isAdmin: true, resolutions: [resolved] }));
    expect(h1()).toBe('Result voided');
    expect(screen.getByText('Voided')).toBeTruthy();
    expect(screen.getByText('It counts for nobody')).toBeTruthy();
    expect(screen.getByText('Autumn League ignores it')).toBeTruthy();
    expect(screen.getByText('Fri 2 Oct, 18:20')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Settle dispute' })).toBeNull();
    await userEvent.click(button('Done')!);
    expect(screen.getByText('It counts for nobody')).toBeTruthy();
    expect(screen.queryByText(/deadline is off/)).toBeNull();
  });

  it.each([
    ['uphold', 'Result kept. It is confirmed now.'],
    ['void', 'Result voided. It counts for nobody.']
  ] as const)('says on the match what the admin just decided: %s', (settledAs, message) => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultDetail
          event={makeMatchDetail({ event_id: resultProposal.event_id })}
          proposals={[]}
          canRecord={false}
          onRefresh={vi.fn<() => void>()}
          settled={settledAs}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('status').textContent).toContain(message);
  });

  it('keeps what the admin just decided on the voided screen of a single result', () => {
    render(detail(disputed(), ana, {}, 'en', { isAdmin: true, resolutions: [resolved] }, 'void'));
    expect(h1()).toBe('Result voided');
    expect(screen.getByText('Result voided. It counts for nobody.')).toBeTruthy();
  });

  const blockedRanked = {
    ranked_blocked: { reason: 'out_of_period', user_ids: [] },
    can_correct: true
  };

  it('offers a blocked disputed result one correction, below the score', () => {
    render(settled(disputed(blockedRanked), ana));
    const notice = screen.getByRole('region', { name: "Can't count as Ranked yet" });
    expect(screen.getAllByRole('link', { name: 'Correct result' })).toHaveLength(1);
    expect(within(notice).queryByRole('link')).toBeNull();
    expect(
      screen.getByRole('table').compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('keeps that one correction on the card after "Done"', async () => {
    render(settled(disputed(blockedRanked), ana));
    await userEvent.click(button('Done')!);
    expect(screen.getAllByRole('link', { name: 'Correct result' })).toHaveLength(1);
  });

  it('gives the admin of a blocked dispute "Settle dispute" alone', () => {
    render(settled(disputed(blockedRanked), ana, { isAdmin: true }));
    expect(screen.queryByRole('link', { name: 'Correct result' })).toBeNull();
    const settle = screen.getByRole('link', { name: 'Settle dispute' });
    expect(hasStyle(settle, buttonStyles.lg)).toBe(true);
    expect(hasStyle(button('Done')!, buttonStyles.md)).toBe(true);
  });
});

const SECOND = '22222222-0000-4000-8000-000000000002';
const otherGroup = () => confirmed({ proposal_id: SECOND, group_number: 2 });

function groups(
  proposals: ResultProposal[],
  match: MatchOverrides = {},
  corrections: Partial<ResultCorrectionsData> = {}
) {
  return (
    <I18nextProvider i18n={createI18n('en')}>
      <MatchResultDetail
        event={makeMatchDetail({
          event_id: resultProposal.event_id,
          timezone: 'UTC',
          event_type: 'competitive',
          competition_status: 'ranked',
          league_name: 'Autumn League',
          creator_id: ana,
          is_past: true,
          as_of: '2026-10-01T12:00:00Z',
          result_summary: {
            ...makeMatchDetail().result_summary,
            expected_group_count: 2,
            confirmed_group_count: proposals.filter((item) => item.status === 'confirmed').length
          },
          ...match
        })}
        proposals={proposals}
        canRecord={false}
        onRefresh={vi.fn<() => void>()}
        corrections={{
          amendments: [],
          amendmentsError: false,
          isAdmin: false,
          callerId: pedro,
          ...corrections
        }}
      />
    </I18nextProvider>
  );
}

/** A correction that voided a confirmed result and has been applied. */
function voidedBy(proposal: ResultProposal): ResultAmendment {
  const at = '2026-10-02T18:20:00Z';
  return {
    amendment_id: 'aaaaaaaa-0000-4000-8000-00000000000a',
    event_id: proposal.event_id,
    proposal_id: proposal.proposal_id,
    group_number: proposal.group_number,
    lifecycle: 'applied',
    base_confirmation_id: resultIds[3]!,
    base_version: 1,
    official_confirmation_id: null,
    requester_id: pedro,
    reason: 'Never played.',
    category: 'OTHER',
    requested_at: at,
    candidate: null,
    decision: null,
    pending_application: false,
    repair_job_id: null,
    repair: null,
    resolution: {
      resolution_id: resultIds[2]!,
      event_id: proposal.event_id,
      proposal_id: proposal.proposal_id,
      group_number: proposal.group_number,
      resolution_kind: 'amendment',
      amendment_id: 'aaaaaaaa-0000-4000-8000-00000000000a',
      base_confirmation_id: resultIds[3]!,
      candidate_version: 1,
      decision: 'void',
      confirmation_id: null,
      actor_id: resultIds[0]!,
      justification: 'Not played.',
      evidence_review_id: null,
      decided_at: at
    },
    can_resolve: false,
    can_submit_candidate: false,
    can_approve: false,
    can_reject: false,
    can_cancel: false
  };
}

const { groupBlocks } = matchResultReviewStyles;

describe('a correction voided the confirmed result', () => {
  it('says it is voided, with no report and nothing to ask for', () => {
    render(detail(confirmed(), pedro, {}, 'en', { amendments: [voidedBy(confirmed())] }));
    expect(h1()).toBe('Result voided');
    expect(screen.getByText('It counts for nobody')).toBeTruthy();
    expect(screen.getByText('Fri 2 Oct, 18:20')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Match report' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Request a correction' })).toBeNull();
  });

  it('keeps it out of the confirmed count and calls the correction a void', () => {
    const one = confirmed();
    render(groups([one, otherGroup()], {}, { amendments: [voidedBy(one)] }));
    expect(h1()).toBe('1 of 2 confirmed');
    const card = screen.getByRole('article', { name: 'Group 1' });
    expect(within(card).getByText('It counts for nobody')).toBeTruthy();
    expect(within(card).queryByRole('link', { name: 'Match report' })).toBeNull();
    const correction = screen.getByRole('article', { name: 'Correction for group 1' });
    expect(within(correction).getByText('Result voided')).toBeTruthy();
    expect(within(correction).queryByText('Correction applied')).toBeNull();
  });

  it('says an admin confirmed a correction, but not for a void', () => {
    const one = confirmed();
    const decided: ResultAmendment = {
      ...voidedBy(one),
      decision: {
        source: 'ADMIN_OVERRIDE',
        actor_id: resultIds[0]!,
        note: 'Checked.',
        decided_at: '2026-10-02T18:20:00Z'
      }
    };
    const view = render(groups([one, otherGroup()], {}, { amendments: [decided] }));
    expect(screen.queryByText('A community admin confirmed it.')).toBeNull();
    view.rerender(
      groups([one, otherGroup()], {}, { amendments: [{ ...decided, resolution: null }] })
    );
    expect(screen.getByText('A community admin confirmed it.')).toBeTruthy();
  });
});

it('offers the match report as a full-size button', () => {
  render(detail(confirmed(), pedro));
  expect(hasStyle(screen.getByRole('link', { name: 'Match report' }), buttonStyles.md)).toBe(true);
});

describe('answering one of several groups', () => {
  it.each([
    ['confirmed', 'Result confirmed'],
    ['pending', 'You said yes']
  ] as const)(
    'ends an approval (%s) on the outcome screen, then returns',
    async (status, title) => {
      mocks.review.mockResolvedValue(receipt(status));
      mocks.ratings.mockResolvedValue({
        status: 'ok',
        value: { revision: 0, match_event_id: resultProposal.event_id, groups: [] }
      });
      render(groups([waiting({ can_approve: true, can_reject: true }), otherGroup()]));
      await userEvent.click(button('Approve result')!);
      await waitFor(() => expect(h1()).toBe(title));
      await userEvent.click(button('Done')!);
      expect(h1()).toBe('1 of 2 confirmed');
      expect(screen.getByRole('heading', { name: 'Other groups' })).toBeTruthy();
    }
  );

  it('ends a dispute on "Dispute sent", and Back returns to the groups', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    render(groups([waiting({ can_reject: true }), otherGroup()]));
    await userEvent.click(button("Something's wrong")!);
    const sheet = await screen.findByRole('dialog', { name: "What's wrong?" });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
    await waitFor(() => expect(h1()).toBe('Dispute sent'));
    await userEvent.click(button('Back')!);
    expect(h1()).toBe('1 of 2 confirmed');
  });

  it('leaves levels out of the dispute sheet of a friendly', async () => {
    render(groups([waiting({ can_reject: true }), otherGroup()], { event_type: 'friendly' }));
    await userEvent.click(button("Something's wrong")!);
    const sheet = await screen.findByRole('dialog', { name: "What's wrong?" });
    expect(
      within(sheet).getByText('This pauses the result. A community admin decides.')
    ).toBeTruthy();
  });

  it('closes the answer on the card once the deadline passed', () => {
    render(
      groups([waiting({ can_approve: true, can_reject: true }), otherGroup()], {
        as_of: '2030-01-01T00:00:00Z'
      })
    );
    const card = screen.getByRole('article', { name: 'Group 1' });
    expect(within(card).getByText(/It is being confirmed\.$/)).toBeTruthy();
    expect(button('Approve result')).toBeNull();
    expect(button("Something's wrong")).toBeNull();
  });

  it('rings the group a link names and spaces the report from the score', () => {
    render(groups([waiting(), otherGroup()]));
    const target = document.getElementById('result-group-1')!;
    expect(hasStyle(target, matchResultReviewStyles.groupTarget)).toBe(true);
    // The shared ring, with the group's own offset.
    const [outline] = stylex.props(controlStyles.focusRing).className!.split(' ');
    expect(target.classList.contains(outline!)).toBe(true);
    expect(hasStyle(screen.getByRole('article', { name: 'Group 1' }), groupBlocks)).toBe(true);
  });
});

it('drops "Dispute sent" once the dispute has been settled', async () => {
  mocks.review.mockResolvedValue(receipt('disputed'));
  const view = render(detail(waiting({ can_reject: true }), pedro));
  await userEvent.click(button("Something's wrong")!);
  const sheet = await screen.findByRole('dialog', { name: "What's wrong?" });
  await userEvent.click(within(sheet).getByRole('radio', { name: 'Score' }));
  await userEvent.click(within(sheet).getByRole('button', { name: 'Send dispute' }));
  await waitFor(() => expect(h1()).toBe('Dispute sent'));
  view.rerender(detail(confirmed(), pedro));
  expect(h1()).not.toBe('Dispute sent');
});

it('asks again about a later version after "Done"', async () => {
  const view = render(detail(waiting({ can_reject: false, can_approve: false }), pedro));
  view.unmount();
  mocks.review.mockResolvedValue(receipt('pending'));
  const next = render(detail(waiting({ can_approve: true }), pedro));
  await userEvent.click(button('Approve result')!);
  await userEvent.click(await screen.findByRole('button', { name: 'Done' }));
  next.rerender(detail({ ...waiting({ can_approve: true }), version: 2 }, pedro));
  expect(h1()).toBe('Is this score right?');
});

it('marks a group without a result with the shared status badge', () => {
  const view = render(<StatusBadge>Awaiting result</StatusBadge>);
  const badge = screen.getByText('Awaiting result').className;
  view.unmount();
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <MatchResultDetail
        event={makeMatchDetail({
          result_summary: { ...makeMatchDetail().result_summary, expected_group_count: 1 }
        })}
        proposals={[]}
        canRecord={false}
        onRefresh={vi.fn<() => void>()}
      />
    </I18nextProvider>
  );
  expect(screen.getByText('Awaiting result').className).toBe(badge);
});

describe('an answer whose re-read is late', () => {
  it('keeps the actions disabled until the match is read again', async () => {
    mocks.review.mockResolvedValue(receipt('pending'));
    const onRefresh = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('slow'));
    const proposal = makeProposal({ can_approve: true, can_correct: true });
    const element = (asOf: string) => (
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={proposal.event_id}
          proposal={proposal}
          timezone="UTC"
          asOf={asOf}
          onRefresh={onRefresh}
        />
      </I18nextProvider>
    );
    const view = render(element(resultProposal.submitted_at));
    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));
    await waitFor(() => expect(screen.getByText('Loading…')).toBeTruthy());
    const link = () => screen.getByText('Correct result').closest('a')!;
    expect(link().getAttribute('aria-disabled')).toBe('true');

    view.rerender(element('2026-10-05T00:00:00.000Z'));
    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    expect(link().getAttribute('aria-disabled')).toBeNull();
  });

  it('holds them over a read that landed before the answer did', async () => {
    let answer!: () => void;
    mocks.review.mockImplementation(
      () => new Promise((resolve) => (answer = () => resolve(receipt('pending'))))
    );
    const onRefresh = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('slow'));
    const proposal = makeProposal({ can_approve: true, can_correct: true });
    const element = (asOf: string) => (
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultReview
          eventId={proposal.event_id}
          proposal={proposal}
          timezone="UTC"
          asOf={asOf}
          onRefresh={onRefresh}
        />
      </I18nextProvider>
    );
    const view = render(element(resultProposal.submitted_at));
    await userEvent.click(screen.getByRole('button', { name: 'Approve result' }));
    view.rerender(element(new Date(Date.parse(resultProposal.submitted_at) + 5_000).toISOString()));
    await act(async () => answer());

    await waitFor(() => expect(screen.getByText('Loading…')).toBeTruthy());
  });

  it('says it once on a screen with several held areas', () => {
    const event = makeMatchDetail({
      event_id: resultProposal.event_id,
      as_of: '2026-10-04T12:00:00.000Z',
      result_summary: { ...makeMatchDetail().result_summary, expected_group_count: 1 }
    });
    const official = makeProposal({
      status: 'confirmed',
      confirmation: {
        confirmation_id: resultIds[3],
        source: 'AUTO_48H',
        confirmed_at: '2026-10-03T12:00:00Z',
        effective_at: '2026-10-03T12:00:00Z',
        actor_id: null
      },
      version_timeline: [
        {
          ...resultProposal.version_timeline[0],
          status: 'confirmed',
          confirmation_id: resultIds[3]
        }
      ]
    });
    awaitNewerRead(event);
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultDetail
          event={event}
          proposals={[official]}
          canRecord={false}
          corrections={{
            amendments: [],
            amendmentsError: false,
            isAdmin: true,
            callerId: resultIds[3]
          }}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );

    // The result card and the correction request are both held.
    expect(
      screen.getByText('Request a correction').closest('a')!.getAttribute('aria-disabled')
    ).toBe('true');
    expect(screen.getAllByText('Loading…')).toHaveLength(1);
  });
});
