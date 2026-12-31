/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { MatchEventDetail } from '../src/features/matches/match-contracts';
import type { ResultAmendment } from '../src/features/matches/result-amendment-model';
import type { ResultLevelEstimate } from '../src/features/matches/result-level-estimate';
import { createI18n } from '../src/i18n/config';
import { makeMatchDetail } from './helpers/match-fixtures';
import { makeMatchManagement } from './helpers/match-management-capabilities';
import type { ManagementParticipant } from '../src/features/matches/match-management-model';
import type { MatchRosterEntry } from '../src/features/matches/match-registration-model';
import type {
  MatchResultResponse,
  ResultCommandReceipt,
  ResultCommandResponse,
  ResultSubmission
} from '../src/features/matches/match-result-model';
import { resultGroupPlayers, resultPlayedOffsets } from '../src/features/matches/match-result-form';
import { resultProposal } from './helpers/match-result-fixtures';
import { parseResultProposals } from '../src/features/matches/match-result-model';

vi.mock('../src/features/matches/match-result.functions', () => ({
  submitMatchEventResult: vi.fn<() => void>(),
  reviewMatchEventResult: vi.fn<() => void>(),
  correctMatchEventResult: vi.fn<() => void>(),
  previewMatchResultLevel: vi.fn<() => void>()
}));
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children: import('react').ReactNode; 'aria-label'?: string }) => (
    <a href="/matches" aria-label={props['aria-label']}>
      {props.children}
    </a>
  ),
  useRouter: () => ({ invalidate: vi.fn<() => Promise<void>>() })
}));
import { RecordMatchResultPage } from '../src/features/matches/RecordMatchResultPage';
import { MatchResultRankedBlocked } from '../src/features/matches/MatchResultRankedBlocked';
import { MatchResultSent } from '../src/features/matches/MatchResultSent';
import { MatchResultDetail } from '../src/features/matches/MatchResultDetail';
import { MatchDetailPage } from '../src/features/matches/MatchDetailPage';
const id = '11111111-1111-4111-8111-111111111111';
const players: ManagementParticipant[] = ['Ana', 'Bea', 'Carlos', 'Davi'].map((name, index) => ({
  user_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  registration_id: id,
  attempt_id: id,
  display_name: name,
  display_level: null,
  is_provisional: false,
  lifecycle: 'accepted',
  participation: 'playing',
  accepted_order: index + 1
}));
const roster: MatchRosterEntry[] = players.map((p) => ({
  display_name: p.display_name,
  display_level: null,
  is_provisional: false,
  participation: 'playing',
  accepted_order: p.accepted_order,
  group_number: 1,
  reserve_position: null,
  registration_source: 'member'
}));
const reload = vi.fn<() => void>();
const submit = vi.fn<(...args: unknown[]) => Promise<MatchResultResponse<ResultSubmission>>>();
const correct =
  vi.fn<(...args: unknown[]) => Promise<ResultCommandResponse<ResultCommandReceipt>>>();
const preview = vi.fn<(...args: unknown[]) => Promise<MatchResultResponse<ResultLevelEstimate>>>();
const sent = vi.fn<() => void>();
const viewer = players[0]!.user_id;
const PLAYED_ROW = /^(Add the time you played|Played )/;
const receipt: ResultSubmission = {
  event_id: id,
  proposal_id: id,
  group_number: 1,
  version: 1,
  request_id: id,
  submitted_at: '2026-10-21T18:00:00Z',
  review_deadline_at: '2026-10-23T18:00:00Z'
};

type Options = Partial<ComponentProps<typeof RecordMatchResultPage>> & {
  match?: Partial<MatchEventDetail>;
};
function mount({ match, ...props }: Options = {}) {
  preview.mockResolvedValue({
    status: 'ok',
    replayed: false,
    value: { status: 'estimated', before: 3, after: 3.06, delta: 0.06 }
  });
  return render(
    <I18nextProvider i18n={createI18n('en')}>
      <RecordMatchResultPage
        event={makeMatchDetail({
          event_id: id,
          timezone: 'UTC',
          event_type: 'competitive',
          ...match
        })}
        management={makeMatchManagement({
          correction: { available: true, target: 'record_result', event_id: id }
        })}
        roster={roster}
        participants={players}
        proposals={[]}
        callerId={viewer}
        onReload={reload}
        onSubmit={submit}
        onCorrect={correct}
        onPreview={preview}
        onSent={sent}
        {...props}
      />
    </I18nextProvider>
  );
}
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const toScore = () => press('Continue');
const review = () => press('Review result');
const set = (number: number) => screen.getByRole('group', { name: `Set ${number}` });
const games = (number: number) => within(set(number)).getAllByRole<HTMLInputElement>('textbox');
/** Columns as shown: the viewer's pair first. */
function score(number: number, a: number, b: number) {
  const fields = games(number);
  for (const [index, value] of [a, b].entries()) {
    fireEvent.change(fields[index]!, { target: { value: String(value) } });
    fireEvent.focusOut(fields[index]!);
  }
}
/** A win for the viewer, two sets to one. */
function win() {
  score(1, 6, 4);
  score(2, 4, 6);
}
async function thirdSet() {
  await userEvent.click(screen.getByRole('switch', { name: 'You finished a third set' }));
}
async function played(value = '2025-10-20T18:30', court = '') {
  await press(PLAYED_ROW);
  const sheet = screen.getByRole('dialog', { name: 'Time and court' });
  fireEvent.change(within(sheet).getByLabelText(/^Played on/), { target: { value } });
  if (court) fireEvent.change(within(sheet).getByLabelText('Court'), { target: { value: court } });
  await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
}
/** A straight win on the review step, with its time. */
async function toReview() {
  await toScore();
  score(1, 6, 4);
  score(2, 6, 3);
  await review();
  await played();
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('record result page', () => {
  it('shows the players step with the planned note, the viewer as "You" and one action', () => {
    mount();
    expect(screen.getByText('Step 1 of 3 · Players').getAttribute('aria-current')).toBe('step');
    expect(screen.getByRole('heading', { level: 1, name: 'Confirm who played' })).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Nothing is sent yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove last set' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to match' })).toBeTruthy();
  });

  it('keeps what was entered between steps and moves focus to the heading', async () => {
    mount();
    await toScore();
    const heading = screen.getByRole('heading', { level: 1, name: 'Enter the score' });
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole('link', { name: 'Back to match' })).toBeNull();
    score(1, 6, 4);
    await press('Back');
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Confirm who played' })
    );
    await toScore();
    expect(games(1).map((field) => field.value)).toEqual(['6', '4']);
  });

  it('puts the viewer pair first and still sends team A and team B', async () => {
    submit.mockResolvedValue({ status: 'ok', replayed: false, value: receipt });
    mount({ callerId: players[2]!.user_id });
    await toScore();
    expect(games(1).map((field) => field.getAttribute('aria-label'))).toEqual([
      'Set 1, You & Davi',
      'Set 1, Ana & Bea'
    ]);
    score(1, 6, 4);
    score(2, 6, 3);
    expect(screen.getByText('You and Davi win 2–0.')).toBeTruthy();
    await review();
    await played();
    await press('Send result');
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      data: {
        sets: [
          { team_a_games: 4, team_b_games: 6, completed: true },
          { team_a_games: 3, team_b_games: 6, completed: true }
        ]
      }
    });
  });

  it('offers the third set switch only at one set each, and keeps its numbers', async () => {
    mount();
    await toScore();
    expect(screen.queryByRole('switch')).toBeNull();
    win();
    expect(screen.getByText("It's a draw, one set each.")).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Set 3' })).toBeNull();
    await thirdSet();
    score(3, 7, 5);
    expect(screen.getByText('You and Bea win 2–1.')).toBeTruthy();
    await thirdSet();
    expect(screen.queryByRole('group', { name: 'Set 3' })).toBeNull();
    await thirdSet();
    expect(games(3).map((field) => field.value)).toEqual(['7', '5']);
    score(2, 6, 3);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Set 3' })).toBeNull();
    expect(screen.getByText('You and Bea win 2–0.')).toBeTruthy();
  });

  it('adds and removes an unfinished third set after two sets to none', async () => {
    mount();
    await toScore();
    score(1, 6, 4);
    score(2, 6, 3);
    await press('Add an unfinished third set');
    expect(document.activeElement).toBe(games(3)[0]);
    score(3, 2, 1);
    expect(screen.getByText('We stopped here')).toBeTruthy();
    score(3, 6, 1);
    expect(set(3).textContent).toContain('A completed third set requires');
    await press('Remove third set');
    expect(screen.queryByRole('group', { name: 'Set 3' })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Add an unfinished third set' })
    );
  });

  it('shows no error before a set is left, then reacts to "Review result" on the first wrong set', async () => {
    mount();
    await toScore();
    expect(screen.queryByText('Use 6–0 to 6–4, 7–5 or 7–6.')).toBeNull();
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Review result' });
    expect(button.disabled).toBe(false);
    await review();
    expect(set(1).textContent).toContain('Use 6–0 to 6–4, 7–5 or 7–6.');
    expect(document.activeElement).toBe(games(1)[0]);
    expect(screen.getByText("Fix set 1 first. 0–0 isn't finished.")).toBeTruthy();
    score(1, 6, 5);
    expect(screen.getByText("Fix set 1 first. 6–5 isn't finished.")).toBeTruthy();
    expect(games(1)[0]!.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('status', { name: /win/ })).toBeNull();
    score(1, 7, 4);
    expect(within(set(1)).queryByRole('button', { name: 'We stopped here' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Enter the score' })).toBeTruthy();
  });

  it('records a stopped set as unfinished, removes the sets after it and undoes on a change', async () => {
    submit.mockResolvedValue({ status: 'ok', replayed: false, value: receipt });
    mount();
    await toScore();
    score(1, 2, 3);
    await press('We stopped here');
    expect(screen.queryByRole('group', { name: 'Set 2' })).toBeNull();
    expect(screen.getByText('It counts as incomplete')).toBeTruthy();
    expect(document.activeElement).toBe(games(1)[0]);
    score(1, 3, 3);
    expect(screen.getByRole('group', { name: 'Set 2' })).toBeTruthy();
    await press('We stopped here');
    await review();
    expect(screen.getByText('It counts as incomplete')).toBeTruthy();
    expect(screen.getByText('No set was finished')).toBeTruthy();
    await played();
    await press('Send result');
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      data: { sets: [{ team_a_games: 3, team_b_games: 3, completed: false }] }
    });
  });

  it('explains the result, the estimate and the 48 hours before sending', async () => {
    mount({ match: { competition_status: 'ranked', league_name: 'Autumn League' } });
    await toReview();
    expect(screen.getByRole('heading', { level: 1, name: 'Check and send' })).toBeTruthy();
    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(screen.getByText('You and Bea win 2–0')).toBeTruthy();
    expect(screen.getByText('Autumn League adds a win')).toBeTruthy();
    expect(screen.getByText('They get 48 hours to check it')).toBeTruthy();
    expect(screen.getByText('No answer counts as a yes')).toBeTruthy();
    expect(await screen.findByText('About +0.06')).toBeTruthy();
    expect(preview.mock.lastCall?.[0]).toMatchObject({
      data: { event_id: id, group_number: 1, court_label: null }
    });
  });

  it.each([
    ['not rated', { status: 'ok', replayed: false, value: { status: 'not_rated' } }],
    [
      'unavailable',
      { status: 'ok', replayed: false, value: { status: 'unavailable', reason: 'later_match' } }
    ],
    ['a failed read', { status: 'error', code: 'unavailable' }]
  ] as const)('shows the level row without a number for %s', async (_name, response) => {
    mount();
    preview.mockResolvedValue(response);
    await toReview();
    await waitFor(() => expect(preview).toHaveBeenCalled());
    expect(screen.getByText('Your level updates')).toBeTruthy();
    expect(screen.queryByText(/About/)).toBeNull();
  });

  it('says a friendly changes no level and asks for no estimate', async () => {
    mount({ match: { event_type: 'friendly' } });
    await toReview();
    expect(screen.getByText('No level changes')).toBeTruthy();
    expect(screen.getByText("Friendlies don't count for the league")).toBeTruthy();
    expect(screen.getByText(/· Friendly$/)).toBeTruthy();
    expect(preview).not.toHaveBeenCalled();
  });

  it('asks for the time when it is missing and refuses a future one in the sheet', async () => {
    mount();
    await toScore();
    score(1, 6, 4);
    await review();
    expect(screen.getByText('Add the time you played')).toBeTruthy();
    await press('Send result');
    const sheet = screen.getByRole('dialog', { name: 'Time and court' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(sheet.textContent).toContain('Enter a real local date and time');
    fireEvent.change(within(sheet).getByLabelText('Played on (UTC)'), {
      target: { value: '2999-01-01T10:00' }
    });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(sheet.textContent).toContain('cannot be in the future');
    fireEvent.change(within(sheet).getByLabelText('Played on (UTC)'), {
      target: { value: '2025-10-20T10:30' }
    });
    fireEvent.change(within(sheet).getByLabelText('Court'), { target: { value: 'Court 2' } });
    expect(within(sheet).getByLabelText('Court').getAttribute('maxlength')).toBe('100');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('Played 10:30 on Court 2')).toBeTruthy();
  });

  it('asks which of the two times a repeated hour was', async () => {
    submit.mockResolvedValue({ status: 'ok', replayed: false, value: receipt });
    mount({ match: { timezone: 'America/New_York' } });
    await toScore();
    score(1, 6, 4);
    await review();
    await press(PLAYED_ROW);
    const sheet = screen.getByRole('dialog', { name: 'Time and court' });
    const field = within(sheet).getByLabelText('Played on (America/New_York)');
    fireEvent.change(field, { target: { value: '2025-11-02T03:30' } });
    expect(within(sheet).queryByRole('radio')).toBeNull();
    fireEvent.change(field, { target: { value: '2025-11-02T01:30' } });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(sheet.textContent).toContain('choosing an offset');
    await userEvent.click(within(sheet).getByRole('radio', { name: 'UTC−5' }));
    expect(within(sheet).getByRole('radio', { name: 'UTC−4' })).toBeTruthy();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await press('Send result');
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      data: { played_local: { local: '2025-11-02 01:30:00', offset_seconds: -18000 } }
    });
  });

  it('swaps actual teams without duplicating a player', async () => {
    mount();
    await press('Change teams');
    fireEvent.change(screen.getByLabelText('Team A · player 2'), {
      target: { value: players[2]!.user_id }
    });
    expect(screen.getByLabelText<HTMLSelectElement>('Team A · player 2').value).toBe(
      players[2]!.user_id
    );
    expect(screen.getByLabelText<HTMLSelectElement>('Team B · player 1').value).toBe(
      players[1]!.user_id
    );
  });

  it('keeps everything while offline and says why nothing can be sent', async () => {
    mount();
    await toReview();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent(window, new Event('offline'));
    expect(screen.getByText(/Reconnect to submit; your draft stays here/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send result' }).disabled).toBe(
      true
    );
    online.mockReturnValue(true);
    fireEvent(window, new Event('online'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send result' }).disabled).toBe(
      false
    );
    expect(screen.getByText('Played at 18:30')).toBeTruthy();
    online.mockRestore();
  });

  it('prompts explicit reload on conflict, never automatically retries', async () => {
    submit.mockResolvedValue({
      status: 'conflict',
      code: 'active_proposal',
      active_version: 1,
      review_deadline_at: '2026-10-24T18:30:00Z'
    });
    mount();
    await toReview();
    await press('Send result');
    await waitFor(() => expect(screen.getByText(/Another result is already pending/)).toBeTruthy());
    expect(screen.getByText(/Version 1 · Review deadline:/)).toBeTruthy();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Send result' })).toBeNull();
    await press('Reload latest result and roster');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('returns a refused set to the score step, on that set', async () => {
    submit.mockResolvedValue({
      status: 'error',
      code: 'invalid_set_score',
      detail: { set_index: 2, side: 'team_b', reason_token: 'INVALID_SET_SCORE' }
    });
    mount();
    await toReview();
    await press('Send result');
    await waitFor(() => expect(set(2).textContent).toContain('Invalid score.'));
    expect(document.activeElement).toBe(games(2)[0]);
    expect(screen.getByText('Fix set 2 first.')).toBeTruthy();
    expect(games(1).map((field) => field.value)).toEqual(['6', '4']);
  });

  it('shows a refused time on its row and keeps the rest', async () => {
    submit.mockResolvedValue({ status: 'error', code: 'future_played_at' });
    mount();
    await toReview();
    await press('Send result');
    await waitFor(() => expect(screen.getByText(/cannot be in the future/)).toBeTruthy());
    const row = screen.getByRole('button', { name: PLAYED_ROW, description: /in the future/ });
    expect(document.activeElement).toBe(row);
    await userEvent.click(row);
    expect(screen.getByRole('dialog').textContent).toContain('cannot be in the future');
  });

  it('returns invalid-team details to the offending team for correction', async () => {
    submit.mockResolvedValue({
      status: 'error',
      code: 'duplicate_player',
      detail: { set_index: null, side: 'team_b', reason_token: 'DUPLICATE_PLAYER' }
    });
    mount();
    await toReview();
    await press('Send result');
    await waitFor(() =>
      expect(screen.getByText(/Team B: A player cannot appear twice/)).toBeTruthy()
    );
    expect(screen.getByLabelText('Team B · player 1').getAttribute('aria-invalid')).toBe('true');
  });

  it('does not offer recording when descriptor forbids it', () => {
    mount({
      management: makeMatchManagement({ correction: { available: false, reason: 'forbidden' } })
    });
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });
  it('renders a blocked warning without granting unauthorized corrections', () => {
    const proposal = parseResultProposals([resultProposal])?.[0];
    if (!proposal) throw new Error('Invalid proposal fixture');
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultRankedBlocked
          eventId={id}
          proposal={{
            ...proposal,
            can_correct: false,
            ranked_blocked: {
              reason: 'membership',
              user_ids: [proposal.teams.team_a[0].user_id]
            }
          }}
        />
      </I18nextProvider>
    );
    const region = screen.getByRole('region', { name: "Can't count as Ranked yet" });
    expect(within(region).queryByRole('link')).toBeNull();
  });
  it('renders the frame header and a surface venue row with a map link, with or without a photo', () => {
    const detail = (photo_url: string | null) => (
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultDetail
          event={makeMatchDetail({
            venue_name: 'PADEL INDOOR MADRID',
            notes: 'Friday open play',
            court_notes: 'Calle de Alcalá',
            photo_url,
            maps_url: 'https://maps.google.com/madrid',
            starts_at: '2026-10-23T18:30:00Z',
            timezone: 'UTC'
          })}
          proposals={[]}
          canRecord={false}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    const view = render(detail(null));
    expect(screen.getByRole('heading', { level: 1, name: 'Match' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Match venue' })).toBeNull();
    const bare = screen.getByRole('link', { name: 'Open map ↗' });
    expect(bare.getAttribute('href')).toBe('https://maps.google.com/madrid');
    expect(screen.getByText('Calle de Alcalá')).toBeTruthy();
    view.unmount();
    render(detail('https://example.com/court.jpg'));
    expect(screen.getByText('PADEL INDOOR MADRID')).toBeTruthy();
    const map = screen.getByRole('link', { name: 'Open map ↗' });
    expect(map.getAttribute('href')).toBe('https://maps.google.com/madrid');
    expect(map.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('img', { name: 'Match venue' }).contains(map)).toBe(false);
    expect(screen.getByRole('img', { name: 'Match venue' }).getAttribute('src')).toBe(
      'https://example.com/court.jpg'
    );
    expect(screen.getByText('Fri, 23 Oct · 18:30–20:00')).toBeTruthy();
  });
  it.each([
    ['en', 'Open map'],
    ['pt-BR', 'Abrir mapa'],
    ['es', 'Abrir mapa']
  ] as const)(
    'names the %s map link from its visible text (label-in-name) beside the venue',
    (locale, visible) => {
      const detail = (photo_url: string | null) => (
        <I18nextProvider i18n={createI18n(locale)}>
          <MatchResultDetail
            event={makeMatchDetail({
              venue_name: 'PADEL INDOOR MADRID',
              photo_url,
              maps_url: 'https://maps.google.com/madrid'
            })}
            proposals={[]}
            canRecord={false}
            onRefresh={vi.fn<() => void>()}
          />
        </I18nextProvider>
      );
      for (const photo of [null, 'https://example.com/court.jpg']) {
        const view = render(detail(photo));
        const map = screen.getByRole('link', { name: new RegExp(`^${visible}`) });
        expect(map.hasAttribute('aria-label')).toBe(false);
        expect(map.textContent).toContain(visible);
        expect(map.parentElement?.textContent).toContain('PADEL INDOOR MADRID');
        view.unmount();
      }
    }
  );
  it('shows the sender and the score of a waiting result without inventing review actions', () => {
    const proposal = parseResultProposals([
      {
        ...resultProposal,
        submitted_by_name: 'Recovery admin',
        version_timeline: [
          { ...resultProposal.version_timeline[0]!, submitted_by_name: 'Recovery admin' }
        ]
      }
    ])?.[0];
    if (!proposal) throw new Error('Invalid proposal fixture');
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultDetail
          event={makeMatchDetail({
            event_id: proposal.event_id,
            is_past: true,
            as_of: resultProposal.submitted_at,
            result_summary: { ...makeMatchDetail().result_summary, expected_group_count: 1 },
            timezone: 'UTC'
          })}
          proposals={[proposal]}
          canRecord={false}
          onRefresh={vi.fn<() => void>()}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Result sent' })).toBeTruthy();
    expect(screen.getByText(/^Recovery sent the result\. It confirms itself /)).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve result' })).toBeNull();
    expect(screen.queryByRole('button', { name: "Something's wrong" })).toBeNull();
  });
  it('shows creator/admin entry even when roster-management actions are locked', () => {
    const event = makeMatchDetail({ event_id: id, is_past: true });
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          event={event}
          management={makeMatchManagement({
            is_organizer: false,
            results_protected: true,
            correction: { available: true, target: 'record_result', event_id: id }
          })}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('link', { name: 'Record result' })).toBeTruthy();
  });
  it('does not advertise post-match result entry on upcoming event detail', () => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchDetailPage
          event={makeMatchDetail({ event_id: id, is_past: false })}
          management={makeMatchManagement({
            is_organizer: false,
            results_protected: true,
            correction: { available: true, target: 'record_result', event_id: id }
          })}
        />
      </I18nextProvider>
    );
    expect(screen.queryByRole('link', { name: 'Record result' })).toBeNull();
  });
  it('sends once, shows the receipt and goes to the match', async () => {
    let resolve: ((result: MatchResultResponse<ResultSubmission>) => void) | undefined;
    submit.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    mount();
    await toReview();
    await press('Send result');
    expect(
      screen.getByRole('button', { name: 'Submitting result…' }).getAttribute('aria-disabled')
    ).toBe('true');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      data: {
        group_number: 1,
        request_id: expect.any(String),
        teams: {
          team_a: players.slice(0, 2).map((p) => p.user_id),
          team_b: players.slice(2).map((p) => p.user_id)
        }
      }
    });
    resolve?.({ status: 'ok', replayed: false, value: receipt });
    const heading = await screen.findByRole('heading', { level: 1, name: 'Result sent' });
    expect(document.activeElement).toBe(heading);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Send result' })).toBeNull();
  });
  it('retains request identity for an explicit network retry of identical facts', async () => {
    submit.mockRejectedValue(new Error('offline'));
    mount();
    await toReview();
    await press('Send result');
    await waitFor(() => expect(screen.getByText(/Could not confirm this change/)).toBeTruthy());
    await press('Send result');
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
  });
  it.each([
    ['a disputed result', undefined],
    ['a correction candidate', 'amendment']
  ] as const)('opens %s prefilled and sends a corrected score', async (_name, kind) => {
    const proposal = parseResultProposals([resultProposal])?.[0];
    if (!proposal) throw new Error('Invalid proposal fixture');
    correct.mockResolvedValue({
      status: 'ok',
      replayed: false,
      value: {
        proposal_id: proposal.proposal_id,
        version: proposal.version + 1,
        status: 'pending',
        confirmation_id: null,
        review_deadline_at: '2026-10-23T18:00:00Z',
        request_id: id
      }
    });
    mount({
      correctionProposalId: proposal.proposal_id,
      proposals: [{ ...proposal, can_correct: kind === undefined }],
      // The page reads only the amendment's proposal.
      amendment:
        kind === undefined
          ? null
          : // oxlint-disable-next-line typescript/no-unsafe-type-assertion
            ({
              proposal_id: proposal.proposal_id,
              category: 'SCORE',
              reason: 'Third set missing.'
            } as ResultAmendment)
    });
    expect(screen.getByText('Correct result')).toBeTruthy();
    // Whoever enters the score reads what was asked for.
    expect(screen.queryByText('Score: “Third set missing.”') !== null).toBe(kind !== undefined);
    await toScore();
    expect(games(1).map((field) => field.value)).toEqual(
      expect.arrayContaining([String(proposal.sets[0]!.team_a_games)])
    );
    await review();
    await press('Send corrected score');
    expect(correct.mock.calls[0]?.[0]).toMatchObject({
      data: {
        proposal_id: proposal.proposal_id,
        expected_version: proposal.version,
        sets: proposal.sets
      }
    });
    expect(await screen.findByText('Your corrected score is sent.')).toBeTruthy();
    expect(sent).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['2026-10-21T18:00:00Z', 'Result sent', '0 of 48 hours'],
    ['2026-10-23T00:00:00Z', '18 hours left', '30 of 48 hours']
  ])('shows the time to check at %s without announcing it', (asOf, title, used) => {
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultSent
          phase="pending"
          timezone="UTC"
          asOf={asOf}
          stakes={null}
          proposal={{
            proposal_id: id,
            version: 1,
            submitted_at: '2026-10-21T18:00:00Z',
            review_deadline_at: '2026-10-23T18:00:00Z'
          }}
        />
      </I18nextProvider>
    );
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(screen.getByText('It confirms itself Fri 23 Oct, 18:00.')).toBeTruthy();
    expect(
      screen.getByRole('meter', { name: 'Time to check' }).getAttribute('aria-valuetext')
    ).toBe(used);
    expect(document.querySelector('[aria-live], [role="timer"]')).toBeNull();
  });
});
describe('record result page with planned pairs', () => {
  // Ana with Carlos against Bea with Davi.
  const planned: MatchRosterEntry[] = roster.map((entry, index) => ({
    ...entry,
    planned_team: index % 2 ? 'team_b' : 'team_a'
  }));
  const team = (name: string) => screen.getByRole('heading', { name }).parentElement!.textContent;

  it('preselects the planned pairs and lets the players be swapped', async () => {
    mount({ roster: planned });
    expect(
      screen.getByText('These are the planned pairs. Confirm or change who played together.')
    ).toBeTruthy();
    expect(team('Team A')).toContain('Carlos');
    expect(team('Team B')).toContain('Bea');
    await press('Change teams');
    await userEvent.selectOptions(screen.getByLabelText('Team A · player 2'), players[1]!.user_id);
    expect(screen.getByLabelText<HTMLSelectElement>('Team B · player 1').value).toBe(
      players[2]!.user_id
    );
  });

  it('keeps the accepted order sentence without planned pairs', () => {
    mount();
    expect(screen.getByText(/Suggested teams follow the accepted order/)).toBeTruthy();
  });
});
describe('result form adapters', () => {
  it('uses actual roster group numbers and playing rows, not ordinal arithmetic', () => {
    expect(
      resultGroupPlayers(
        [{ ...roster[0]!, accepted_order: 9, group_number: 2 }],
        [{ ...players[0]!, accepted_order: 9 }],
        2
      )
    ).toHaveLength(1);
    expect(
      resultGroupPlayers(roster, [{ ...players[0]!, participation: 'reserve_not_playing' }], 1)
    ).toEqual([]);
  });
  it('only requests an offset for ambiguous local instants', () => {
    expect(resultPlayedOffsets('2026-11-01', '01:30', 'America/New_York')).toEqual([
      -14400, -18000
    ]);
    expect(resultPlayedOffsets('2026-03-08', '02:30', 'America/New_York')).toEqual([]);
    expect(resultPlayedOffsets('2026-10-20', '18:30', 'UTC')).toEqual([0]);
  });
});

describe('results of several groups (GMcbD, u6KFJb, ehU5p)', () => {
  const uuid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
  const names = ['Tomás Roca', 'Carlos Díaz', 'Pedro López', 'Ana Martínez'];
  const person = (group: number, n: number) => ({
    user_id: uuid(group * 10 + n),
    display_name: names[n]!,
    is_provisional: false
  });
  const me = uuid(10);
  const sentAt = '2026-10-01T12:00:00Z';
  const deadline = '2026-10-03T12:00:00Z';

  function makeGroup(number: number, overrides: Record<string, unknown> = {}) {
    const submittedBy = uuid(number * 10 + 2);
    const base = {
      ...resultProposal,
      proposal_id: uuid(90 + number),
      group_number: number,
      teams: {
        team_a: [person(number, 0), person(number, 1)],
        team_b: [person(number, 2), person(number, 3)]
      },
      submitted_by: submittedBy,
      submitted_by_name: 'Pedro López',
      version_timeline: [
        {
          ...resultProposal.version_timeline[0]!,
          submitted_by: submittedBy,
          submitted_by_name: 'Pedro López'
        }
      ]
    };
    const proposal = parseResultProposals([{ ...base, ...overrides }])?.[0];
    if (!proposal) throw new Error('Invalid group fixture');
    return proposal;
  }
  function confirmedGroup(number: number) {
    const confirmation = uuid(80 + number);
    const base = makeGroup(number);
    return makeGroup(number, {
      status: 'confirmed',
      confirmation: {
        confirmation_id: confirmation,
        source: 'AUTO_48H',
        confirmed_at: deadline,
        effective_at: deadline,
        actor_id: null
      },
      version_timeline: [
        { ...base.version_timeline[0]!, status: 'confirmed', confirmation_id: confirmation }
      ]
    });
  }
  const disputedGroup = (number: number, overrides: Record<string, unknown> = {}) => {
    const base = makeGroup(number);
    const dispute = {
      rejector_id: uuid(number * 10),
      rejector_name: 'Tomás Roca',
      reason_code: 'SCORE_INCORRECT',
      reason_note: null,
      decided_at: sentAt
    };
    return makeGroup(number, {
      status: 'disputed',
      dispute_evidence: dispute,
      version_timeline: [
        {
          ...base.version_timeline[0]!,
          status: 'disputed',
          decisions: [
            {
              reviewer_id: dispute.rejector_id,
              reviewer_name: dispute.rejector_name,
              decision: 'reject',
              reason_code: dispute.reason_code,
              reason_note: null,
              decided_at: sentAt
            }
          ]
        }
      ],
      ...overrides
    });
  };
  const waitingForMe = () => makeGroup(1, { can_approve: true, can_reject: true });

  type Groups = Partial<ComponentProps<typeof MatchResultDetail>> & {
    confirmed?: number;
    callerId?: string;
    corrections?: Partial<NonNullable<ComponentProps<typeof MatchResultDetail>['corrections']>>;
  };
  function detail({ confirmed = 1, callerId = me, corrections, ...props }: Groups = {}) {
    return (
      <I18nextProvider i18n={createI18n('en')}>
        <MatchResultDetail
          event={makeMatchDetail({
            event_id: resultProposal.event_id,
            venue_name: 'Central Courts',
            photo_url: 'https://example.com/court.jpg',
            timezone: 'UTC',
            event_type: 'competitive',
            competition_status: 'ranked',
            league_name: 'Autumn League',
            creator_id: uuid(1),
            is_past: true,
            as_of: sentAt,
            result_summary: {
              ...makeMatchDetail().result_summary,
              expected_group_count: 3,
              confirmed_group_count: confirmed
            }
          })}
          proposals={[waitingForMe(), confirmedGroup(2), disputedGroup(3)]}
          canRecord={false}
          onRefresh={vi.fn<() => void>()}
          corrections={{
            amendments: [],
            amendmentsError: false,
            isAdmin: false,
            callerId,
            ...corrections
          }}
          {...props}
        />
      </I18nextProvider>
    );
  }
  const h1 = () => screen.getByRole('heading', { level: 1 }).textContent;
  const others = (name = 'Other groups') => screen.getByRole('region', { name });
  const rows = (name?: string) =>
    within(others(name))
      .getAllByRole('link')
      .map((link) => link.textContent);
  const bar = () => document.querySelector<HTMLElement>('[data-match-action-bar]');

  it('puts the own waiting group first, with its actions in the sticky bar', () => {
    render(detail());
    expect(h1()).toBe('1 of 3 confirmed');
    expect(screen.getByText('Group 1 is waiting for you or Carlos.')).toBeTruthy();
    const own = screen.getByRole('article', { name: 'Group 1' });
    expect(within(own).getByRole('table')).toBeTruthy();
    expect(own.textContent).toContain('Pending');
    expect(own.compareDocumentPosition(others()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      within(bar()!)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual(['Approve result', "Something's wrong"]);
    // The deadline and what a yes means are readable before answering.
    expect(bar()!.textContent).toContain('It confirms itself Sat 3 Oct, 12:00.');
    expect(
      within(own).getByRole('button', { name: 'What this means' }).getAttribute('aria-expanded')
    ).toBe('false');
    expect(rows()).toEqual([
      expect.stringMatching(/^2.*Tomás & Carlos.*vs Pedro & Ana|^2.*beat/),
      expect.stringContaining('Disputed')
    ]);
    expect(rows()[0]).toContain('Confirmed');
    expect(screen.queryByRole('link', { name: 'Request a correction' })).toBeNull();
    const more = screen.getByRole('button', { name: 'Match details' }).parentElement!;
    expect(within(more).getByRole('link', { name: /Open map/, hidden: true })).toBeTruthy();
    // Frame u0AZIu: a short card, without the venue photo.
    expect(within(more).queryByRole('img', { hidden: true, name: 'Match venue' })).toBeNull();
    expect(
      within(more).getByRole('heading', { hidden: true, name: 'Central Courts' })
    ).toBeTruthy();
  });

  it('shows every group in the list to a viewer who did not play', () => {
    render(
      detail({ callerId: uuid(1), proposals: [makeGroup(1), confirmedGroup(2), disputedGroup(3)] })
    );
    expect(screen.getByText('Group 1 is waiting for an answer.')).toBeTruthy();
    expect(screen.queryByRole('article')).toBeNull();
    expect(rows('Groups')).toHaveLength(3);
    expect(bar()).toBeNull();
  });

  it('gives a finished match its own heading, with the own group and no actions', () => {
    render(detail({ confirmed: 3, proposals: [1, 2, 3].map((number) => confirmedGroup(number)) }));
    expect(h1()).toBe('All 3 confirmed');
    expect(screen.getByText('Every group has a confirmed result.')).toBeTruthy();
    const own = screen.getByRole('article', { name: 'Group 1' });
    expect(within(own).getByRole('link', { name: 'Match report' })).toBeTruthy();
    expect(within(own).queryByRole('button')).toBeNull();
    expect(bar()).toBeNull();
    expect(screen.queryByRole('link', { name: 'Request a correction' })).toBeNull();
  });

  it('names the voided group when nothing else is waiting', () => {
    const voided = (number: number) => ({
      resolution_id: uuid(60 + number),
      event_id: resultProposal.event_id,
      proposal_id: uuid(90 + number),
      group_number: number,
      resolution_kind: 'first_confirmation' as const,
      amendment_id: null,
      base_confirmation_id: null,
      candidate_version: 1,
      decision: 'void' as const,
      confirmation_id: null,
      actor_id: uuid(1),
      justification: 'Not played.',
      evidence_review_id: null,
      decided_at: sentAt
    });
    const view = (numbers: number[]) =>
      detail({
        confirmed: 3 - numbers.length,
        proposals: [1, 2, 3].map((n) =>
          numbers.includes(n) ? disputedGroup(n) : confirmedGroup(n)
        ),
        corrections: {
          resolutions: numbers.map(voided),
          amendments: [],
          amendmentsError: false,
          isAdmin: false
        }
      });
    const { rerender } = render(view([3]));
    expect(screen.getByText('Group 3 was voided.')).toBeTruthy();
    rerender(view([2, 3]));
    expect(screen.getByText('Groups 2 and 3 were voided.')).toBeTruthy();
  });

  it('opens a picked group on top and keeps the waiting one first in the list', () => {
    render(detail({ selectedGroup: 3 }));
    expect(screen.getByRole('article', { name: 'Group 3' })).toBeTruthy();
    expect(document.activeElement?.id).toBe('result-group-3');
    expect(rows()[0]).toContain('Pending');
    cleanup();
    render(detail({ selectedGroup: 9 }));
    expect(screen.getByRole('article', { name: 'Group 1' })).toBeTruthy();
  });

  it('lets the creator or an admin record a missing result from its row', () => {
    const proposals = [confirmedGroup(1)];
    const view = render(detail({ callerId: uuid(1), proposals, canRecord: true }));
    expect(screen.getByText('Group 2 has no result yet.')).toBeTruthy();
    expect(rows('Groups')[1]).toContain('No result yet');
    view.rerender(detail({ callerId: uuid(1), proposals, canRecord: true, selectedGroup: 2 }));
    expect(screen.getByRole('link', { name: 'Record result' })).toBeTruthy();
    view.rerender(detail({ callerId: uuid(1), proposals, selectedGroup: 2 }));
    expect(screen.queryByRole('link', { name: 'Record result' })).toBeNull();
  });

  it('offers a picked disputed group to settle for an admin and to correct for an organizer', () => {
    const proposals = [
      confirmedGroup(1),
      confirmedGroup(2),
      disputedGroup(3, { can_correct: true })
    ];
    const props = { confirmed: 2, callerId: uuid(1), proposals, selectedGroup: 3 };
    const view = render(detail(props));
    expect(screen.getByText('Group 3 is waiting for an admin.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Correct result' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Settle dispute' })).toBeNull();
    view.rerender(
      detail({ ...props, corrections: { amendments: [], amendmentsError: false, isAdmin: true } })
    );
    expect(screen.getByRole('link', { name: 'Settle dispute' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Correct result' })).toBeNull();
  });

  it('offers the correction of a pending group to who may correct it', () => {
    render(
      detail({
        callerId: uuid(1),
        selectedGroup: 1,
        proposals: [makeGroup(1, { can_correct: true })]
      })
    );
    expect(screen.getByRole('link', { name: 'Correct result' })).toBeTruthy();
    expect(bar()).toBeNull();
  });

  it('keeps every open correction action on the page', () => {
    const amendment = {
      category: null,
      amendment_id: uuid(70),
      event_id: resultProposal.event_id,
      proposal_id: uuid(92),
      group_number: 2,
      lifecycle: 'disputed',
      base_confirmation_id: uuid(82),
      base_version: 1,
      official_confirmation_id: uuid(82),
      requester_id: me,
      reason: 'Score recorded backwards',
      requested_at: sentAt,
      candidate: {
        version: 2,
        submitted_by: me,
        submitted_at: sentAt,
        review_deadline_at: deadline,
        teams: { team_a: [uuid(20), uuid(21)], team_b: [uuid(22), uuid(23)] },
        sets: resultProposal.sets,
        classification: 'incomplete',
        played_at_utc: sentAt,
        played_at_local: '2026-10-01 12:00:00',
        played_at_offset_seconds: 0,
        court_label: null,
        team_a_approval_count: 0,
        team_b_approval_count: 0,
        required_team_coverage_count: 2,
        received_team_coverage_count: 0,
        caller_decision: null
      },
      decision: null,
      pending_application: false,
      repair_job_id: null,
      repair: null,
      resolution: null,
      can_resolve: true,
      can_submit_candidate: true,
      can_approve: false,
      can_reject: false,
      can_cancel: true
    } as ResultAmendment;
    render(
      detail({ corrections: { amendments: [amendment], amendmentsError: false, isAdmin: true } })
    );
    for (const name of ['Resolve result', 'Cancel correction'])
      expect(screen.getByRole('button', { name })).toBeTruthy();
    // A disputed score is replaced on the correction page.
    expect(screen.getByRole('link', { name: 'Open correction' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Replace proposed result' })).toBeNull();
  });

  it('never says "No result yet" when the results could not be read', () => {
    render(detail({ proposals: [], proposalsError: true }));
    expect(screen.getByRole('alert').textContent).toContain('could not be loaded');
    expect(screen.queryByText('No result yet')).toBeNull();
  });
});

describe('record page of a group with a result', () => {
  it('shows it to its viewer with the decision taken on it', () => {
    const parsed = parseResultProposals([resultProposal])?.[0];
    if (!parsed) throw new Error('Invalid proposal fixture');
    const proposal = { ...parsed, status: 'disputed' as const, can_correct: false };
    mount({
      proposals: [proposal],
      callerId: proposal.teams.team_a[0].user_id,
      corrections: {
        amendments: [],
        amendmentsError: false,
        isAdmin: false,
        resolutions: [
          {
            resolution_id: id,
            event_id: proposal.event_id,
            proposal_id: proposal.proposal_id,
            group_number: proposal.group_number,
            resolution_kind: 'first_confirmation',
            amendment_id: null,
            base_confirmation_id: null,
            candidate_version: proposal.version,
            decision: 'void',
            confirmation_id: null,
            actor_id: id,
            justification: 'Not played.',
            evidence_review_id: null,
            decided_at: '2026-10-02T12:00:00Z'
          }
        ]
      }
    });
    expect(screen.getByText('It counts for nobody')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
  });
});
