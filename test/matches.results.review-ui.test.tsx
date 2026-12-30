/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultProposal,
  ResultRejectionReason
} from '../src/features/matches/match-result-model';
import { parseResultProposals } from '../src/features/matches/match-result-model';
import { createI18n } from '../src/i18n/config';
import { resultProposal, resultIds } from './helpers/match-result-fixtures';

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

const mocks = vi.hoisted(() => ({ review: vi.fn<ReviewMutation>() }));

vi.mock('../src/features/matches/match-result.functions', () => ({
  reviewMatchEventResult: mocks.review
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="/matches" className={className}>
      {children}
    </a>
  )
}));

import { styles as buttonStyles } from '../src/components/ui/Button/button.styles';
import { MatchResultReview } from '../src/features/matches/MatchResultReview';
import { matchResultReviewStyles } from '../src/features/matches/match-result.styles';

function hasStyle(element: Element, style: StyleXStyles) {
  return stylex
    .props(style)
    .className!.split(' ')
    .every((name) => element.classList.contains(name));
}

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
  compact = false,
  asOf = resultProposal.submitted_at
) {
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <MatchResultReview
        eventId={proposal.event_id}
        proposal={proposal}
        timezone="UTC"
        asOf={asOf}
        compact={compact}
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
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('result lifecycle review UI', () => {
  it('places Approve above the secondary action in the sticky bar slot, through the same controller', async () => {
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
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    const bar = slot.querySelector<HTMLElement>('[data-match-action-bar]');
    if (!bar) throw new Error('Missing sticky action bar');
    const buttons = within(bar).getAllByRole('button');
    expect(buttons.map((item) => item.textContent)).toEqual(['Approve', 'Reject']);
    // The bar is a column: the card row's flex basis would turn into a 160px height there.
    for (const button of buttons)
      expect(hasStyle(button, matchResultReviewStyles.action)).toBe(false);
    expect(
      within(screen.getByRole('article', { name: /Group/ })).queryByRole('button', {
        name: 'Approve'
      })
    ).toBeNull();
    await userEvent.click(buttons[0]!);
    expect(await screen.findByText(/Approval recorded for this version/)).toBeTruthy();
    expect(mocks.review).toHaveBeenCalledTimes(1);
    slot.remove();
  });

  it('sizes Approve and Reject as a wrapping row only inside the card', () => {
    mount(makeProposal({ can_approve: true, can_reject: true }));

    for (const name of ['Approve', 'Reject'])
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

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Approval recorded for this version/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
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

    expect(screen.getByRole('heading', { name: 'Result proposal' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.getByText('Pending · not confirmed')).toBeTruthy();
    expect(screen.getByRole('timer', { name: 'Auto-confirms in 48h' })).toBeTruthy();
    expect(
      screen.getByText(
        'No rating or League stats apply yet. Eligible players may approve or reject.'
      )
    ).toBeTruthy();
  });

  it('labels confirmed non-ratable facts without implying rating effects', () => {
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

    expect(screen.getByText('Confirmed · manual')).toBeTruthy();
    expect(screen.getByText('Friendly · no rating effect')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
  });

  it('keeps multi-group pending facts, countdown, and eligible actions in compact cards', () => {
    mount(makeProposal({ can_approve: true, can_reject: true }), vi.fn(), true);

    expect(screen.getByRole('heading', { name: 'Group 1' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Set scores' })).toBeTruthy();
    expect(screen.getByRole('timer', { name: 'Auto-confirms in 48h' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
  });

  it('keeps countdown anchored to asOf when the device wall clock jumps', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(resultProposal.submitted_at));
    mount(makeProposal(), vi.fn(), true);

    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    vi.setSystemTime(new Date('2036-10-01T12:00:00.000Z'));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));

    expect(screen.getByRole('timer', { name: 'Auto-confirms in 48h' })).toBeTruthy();
  });

  it.each([false, true])(
    'reseeds %s countdown when proposal version changes without an asOf change',
    async (compact) => {
      vi.useFakeTimers();
      const asOf = '2026-10-01T12:00:00.000Z';
      vi.setSystemTime(new Date(asOf));
      const firstVersion = makeProposal({
        submitted_at: '2026-10-01T10:00:00.000Z',
        review_deadline_at: '2026-10-03T10:00:00.000Z',
        version_timeline: [
          {
            version: 1,
            status: 'pending',
            submitted_by: resultIds[0]!,
            submitted_by_name: 'Player',
            submitted_at: '2026-10-01T10:00:00.000Z',
            review_deadline_at: '2026-10-03T10:00:00.000Z',
            decisions: [],
            confirmation_id: null
          }
        ]
      });
      const view = mount(firstVersion, vi.fn<() => void>(), compact, asOf);
      await act(async () => vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000));
      expect(screen.getByRole('timer', { name: 'Auto-confirms in 44h' })).toBeTruthy();

      view.rerender(
        <I18nextProvider i18n={createI18n('en')}>
          <MatchResultReview
            eventId={firstVersion.event_id}
            proposal={makeVersionTwoProposal()}
            timezone="UTC"
            asOf={asOf}
            compact={compact}
            onRefresh={vi.fn<() => void>()}
          />
        </I18nextProvider>
      );
      expect(screen.getByRole('timer', { name: 'Auto-confirms in 48h' })).toBeTruthy();
    }
  );

  it('preserves approval announcement after authoritative status becomes confirmed', async () => {
    mocks.review.mockResolvedValue(receipt('confirmed'));
    const initial = makeProposal({ can_approve: true });
    const view = mount(initial);

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(
      await screen.findByText(/Approval recorded\. The server confirmed this result/)
    ).toBeTruthy();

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
      /Approval recorded\. The server confirmed this result/
    );
  });

  it('preserves rejection announcement after proposal becomes disputed', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    const initial = makeProposal({ can_reject: true });
    const view = mount(initial);
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dispute result' });
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Score incorrect' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Submit dispute' }));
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
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dispute result' });
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Score incorrect' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Submit dispute' }));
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

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Approval recorded for this version/)).toBeTruthy();
    expect(screen.queryByText(/Result disputed/)).toBeNull();
  });

  it('opens a named rejection dialog, validates Other, submits note, and returns focus', async () => {
    mocks.review.mockResolvedValue(receipt('disputed'));
    mount(makeProposal({ can_reject: true }));

    const reject = screen.getByRole('button', { name: 'Reject' });
    await userEvent.click(reject);
    const dialog = await screen.findByRole('dialog', { name: 'Dispute result' });
    const other = within(dialog).getByRole('radio', { name: 'Other' });
    expect(
      hasStyle(
        within(dialog).getByRole('button', { name: 'Submit dispute' }),
        buttonStyles.destructiveSolid
      )
    ).toBe(true);
    expect(other).toBeTruthy();

    await userEvent.click(other);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Submit dispute' }));
    const note = within(dialog).getByRole('textbox', { name: /Add a note/ });
    expect(note.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByText('Add a note when selecting Other.')).toBeTruthy();
    expect(document.activeElement).toBe(note);

    await userEvent.type(note, 'The match was stopped before play.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Submit dispute' }));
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
    expect(document.activeElement).toBe(screen.getByRole('article', { name: 'Group 1' }));
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
  });

  it('supports Escape close and restores focus to the action that opened the dialog', async () => {
    mount(makeProposal({ can_reject: true }));
    const reject = screen.getByRole('button', { name: 'Reject' });

    await userEvent.click(reject);
    expect(await screen.findByRole('dialog', { name: 'Dispute result' })).toBeTruthy();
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

    const approve = screen.getByRole('button', { name: 'Approve' });
    await userEvent.click(approve);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Recording approval…' }).disabled
    ).toBe(true);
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
      expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    });

    it('tells other participants who must resolve it, without a correction link', () => {
      mount(makeProposal({ ranked_blocked: { reason: 'out_of_period', user_ids: [] } }));
      const notice = screen.getByRole('region', { name: "Can't count as Ranked yet" });
      expect(notice.textContent).toContain('outside the League period');
      expect(notice.textContent).toContain('organizer or a community Admin');
      expect(within(notice).queryByRole('link')).toBeNull();
    });

    it('stays visible in the compact multi-group card', () => {
      mount(makeProposal({ ranked_blocked: blocked, can_correct: true }), vi.fn(), true);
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

  it('announces the auto-confirm countdown politely and shows the stored deadline', () => {
    mount(makeProposal({ can_approve: true }));

    const timer = screen.getByRole('timer', { name: 'Auto-confirms in 48h' });
    expect(timer.getAttribute('aria-live')).toBe('polite');
    expect(timer.getAttribute('aria-atomic')).toBe('true');
    expect(screen.getByText(/Auto-confirm deadline:/)).toBeTruthy();
  });

  it('reads the score as pairs by sets, without relying on colour', () => {
    mount(makeProposal());

    const table = screen.getByRole('table', { name: 'Set scores' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByRole('columnheader', { name: /Set 3/ })).toBeTruthy();
    expect(within(table).getAllByRole('rowheader')).toHaveLength(2);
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

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload latest result and roster' })).toBeTruthy();
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
});
