/** @vitest-environment jsdom */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResultAmendment } from '../src/features/matches/result-amendment-model';
import type { ResultLevelEstimate } from '../src/features/matches/result-level-estimate';
import type { ResultSetRow } from '../src/features/matches/match-result-model';
import { MatchResultScoreboard } from '../src/features/matches/MatchResultScoreboard';
import { ResultMeaning, resultVerdict } from '../src/features/matches/ResultMeaning';
import {
  formatResultMoment,
  resultMeaning,
  resultOutcome,
  resultPhase,
  reviewClock,
  setsFromSide,
  shortName,
  singleLine,
  viewerSide,
  whoCanAnswer
} from '../src/features/matches/result-rules';
import { useResultClock } from '../src/features/matches/use-result-clock';
import { createI18n, supportedLocales } from '../src/i18n/config';

const player = (user_id: string, display_name: string | null) => ({
  user_id,
  display_name,
  is_provisional: false
});
const teams = {
  team_a: [player('you', 'Tomás Roca'), player('ana', 'Ana Martínez')] as [
    ReturnType<typeof player>,
    ReturnType<typeof player>
  ],
  team_b: [player('pedro', 'Pedro López'), player('carlos', 'Carlos Díaz')] as [
    ReturnType<typeof player>,
    ReturnType<typeof player>
  ]
};
const sets = (...scores: [number, number, boolean?][]): ResultSetRow[] =>
  scores.map(([team_a_games, team_b_games, completed = true], index) => ({
    position: index + 1,
    team_a_games,
    team_b_games,
    completed
  }));
const aWins = sets([6, 4], [4, 6], [7, 5]);
const draw = sets([6, 4], [4, 6]);
const incomplete = sets([6, 2], [4, 3, false]);
const ranked = {
  event_type: 'competitive' as const,
  competition_status: 'ranked' as const,
  league_name: 'Autumn League'
};
const unranked = { ...ranked, competition_status: 'unranked' as const, league_name: null };
const friendly = { ...unranked, event_type: 'friendly' as const };
const estimate = (delta: number): ResultLevelEstimate => ({
  status: 'estimated',
  before: 3,
  after: 3 + delta,
  delta
});

/** The text of the meaning rows, as "title|meta" per row. */
function rows(
  input: Parameters<typeof resultMeaning>[0],
  locale: (typeof supportedLocales)[number] = 'en'
) {
  const view = render(
    createElement(
      I18nextProvider,
      { i18n: createI18n(locale) },
      createElement(ResultMeaning, { meaning: resultMeaning(input) })
    )
  );
  const result = [...view.container.querySelectorAll('li')].map((row) =>
    [...row.querySelectorAll('span[id]')].map((part) => part.textContent).join('|')
  );
  view.unmount();
  return result;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('viewer side', () => {
  it('finds the pair and turns the sets around for pair B', () => {
    expect(viewerSide(teams, 'ana')).toBe('team_a');
    expect(viewerSide(teams, 'carlos')).toBe('team_b');
    expect(viewerSide(teams, 'admin')).toBeNull();
    expect(viewerSide(teams, null)).toBeNull();
    expect(setsFromSide(aWins, 'team_b')[0]).toEqual({
      position: 1,
      first: 4,
      second: 6,
      completed: true
    });
    for (const side of ['team_a', null] as const)
      expect(setsFromSide(aWins, side)[0]).toMatchObject({ first: 6, second: 4 });
  });
});

describe('outcome from the viewer’s side', () => {
  const verdict = (callerId: string, played = aWins, people = teams) =>
    resultVerdict(createI18n('en').t, resultOutcome(people, played, callerId));

  it.each([
    ['you', 'You and Ana win 2–1.'],
    ['ana', 'You and Tomás win 2–1.'],
    ['pedro', 'Tomás and Ana win 2–1.'],
    ['admin', 'Tomás and Ana win 2–1.']
  ])('a team won, seen by %s', (callerId, text) => {
    expect(verdict(callerId)).toBe(text);
  });
  it('names the viewer’s pair when pair B wins', () => {
    expect(verdict('pedro', sets([4, 6], [3, 6]))).toBe('You and Carlos win 2–0.');
  });
  it.each(['you', 'pedro', 'admin'])('a draw and an incomplete match, seen by %s', (callerId) => {
    expect(verdict(callerId, draw)).toBe("It's a draw, one set each.");
    expect(verdict(callerId, incomplete)).toBe('It counts as incomplete');
  });
  it('never mixes a draw and an incomplete match', () => {
    expect(resultOutcome(teams, draw, 'you')).toEqual({ code: 'draw', thirdSet: false });
    expect(resultOutcome(teams, sets([6, 4], [4, 6], [2, 1, false]), 'you')).toEqual({
      code: 'draw',
      thirdSet: true
    });
    expect(resultOutcome(teams, incomplete, 'you')).toEqual({
      code: 'incomplete',
      finishedSets: 1
    });
    expect(resultOutcome(teams, sets([3, 3, false]), 'you')).toEqual({
      code: 'incomplete',
      finishedSets: 0
    });
  });
  it('keeps the win after two sets to none with an unfinished third set', () => {
    expect(resultOutcome(teams, sets([6, 0], [6, 0], [2, 1, false]), 'you')).toMatchObject({
      code: 'win',
      winnerSets: 2,
      loserSets: 0
    });
  });
  it('never writes null or an empty name', () => {
    const anonymous = {
      team_a: [teams.team_a[0], player('gone', null)] as typeof teams.team_a,
      team_b: [player('one', null), player('two', '  ')] as typeof teams.team_b
    };
    expect(verdict('you', aWins, anonymous)).toBe('You and Player win 2–1.');
    expect(verdict('you', sets([4, 6], [4, 6]), anonymous)).toBe('Player and Player win 2–0.');
    expect(shortName('')).toBeNull();
    expect(shortName(null)).toBeNull();
  });
});

describe('what a result means', () => {
  const input = (
    callerId: string,
    match: Parameters<typeof resultMeaning>[0]['match'],
    played = aWins,
    value: ResultLevelEstimate | null = null
  ) => ({ match, teams, sets: played, callerId, estimate: value });

  it('ranked win and loss, from either pair', () => {
    for (const callerId of ['you', 'ana']) {
      expect(rows(input(callerId, ranked, aWins, estimate(0.06)))[0]).toMatch(
        /\|Autumn League adds a win$/
      );
      expect(rows(input(callerId, ranked, aWins, estimate(0.06)))[1]).toBe(
        'Your level goes up|About +0.06'
      );
    }
    for (const callerId of ['pedro', 'carlos']) {
      expect(rows(input(callerId, ranked))).toEqual([
        'Tomás and Ana win 2–1|Autumn League adds a loss',
        'Your level updates'
      ]);
    }
  });
  it('says the level goes up only for a positive estimate', () => {
    expect(rows(input('you', ranked, aWins, estimate(-0.03)))[1]).toBe(
      'Your level goes down|About -0.03'
    );
    for (const delta of [0, 0.001, -0.001])
      expect(rows(input('you', ranked, aWins, estimate(delta)))[1]).toBe(
        'Your level stays about the same|About 0.00'
      );
    for (const value of [
      { status: 'not_rated' },
      { status: 'unavailable', reason: 'later_match' }
    ] as const)
      expect(rows(input('you', ranked, aWins, value))[1]).toBe('Your level updates');
  });
  it.each(['you', 'pedro'])('ranked draw, seen by %s', (callerId) => {
    expect(rows(input(callerId, ranked, draw, estimate(-0.01)))).toEqual([
      'It counts as a draw|Autumn League adds a draw',
      'Your level updates too|A draw moves it only a little'
    ]);
  });
  it.each(['you', 'pedro'])('competitive unranked has no league row, seen by %s', (callerId) => {
    expect(resultMeaning(input(callerId, unranked)).league).toBeNull();
    expect(rows(input(callerId, unranked, draw))[0]).toBe(
      'It counts as a draw|One set each, no third set'
    );
    expect(rows(input(callerId, unranked))[1]).toBe('Your level updates');
  });
  it('has no league row without a league name', () => {
    expect(resultMeaning(input('you', { ...ranked, league_name: null })).league).toBeNull();
  });
  it.each(['you', 'pedro'])('friendly, seen by %s', (callerId) => {
    expect(rows(input(callerId, friendly, aWins, estimate(0.5)))).toEqual([
      expect.stringMatching(/\|It goes in your match history$/),
      "No level changes|Friendlies don't count for the league"
    ]);
    expect(rows(input(callerId, friendly, incomplete))).toEqual([
      'It counts as incomplete|It goes in your match history',
      "No level changes|Friendlies don't count for the league"
    ]);
  });
  it.each(['you', 'pedro'])('incomplete, seen by %s', (callerId) => {
    expect(rows(input(callerId, ranked, incomplete))).toEqual([
      'It counts as incomplete|Only one set was finished',
      'No level changes|The league table stays the same'
    ]);
    expect(rows(input(callerId, unranked, sets([2, 2, false])))).toEqual([
      'It counts as incomplete|No set was finished',
      'No level changes'
    ]);
  });
  it('names the pair, not "you", for a viewer who did not play', () => {
    expect(rows(input('admin', ranked, aWins, estimate(0.2)))).toEqual([
      'Tomás and Ana win 2–1|Autumn League adds a win for Tomás and Ana',
      "The players' levels update"
    ]);
    expect(rows(input('admin', ranked, draw))).toEqual([
      'It counts as a draw|Autumn League adds a draw for both pairs',
      "The players' levels update"
    ]);
    expect(rows(input('admin', friendly))[0]).toBe(
      "Tomás and Ana win 2–1|It goes in the players' match history"
    );
    expect(rows(input('admin', ranked, incomplete))[1]).toBe(
      'No level changes|The league table stays the same'
    );
  });
  it('adds the rows a screen passes', () => {
    const view = render(
      createElement(
        I18nextProvider,
        { i18n: createI18n('en') },
        createElement(ResultMeaning, {
          meaning: resultMeaning(input('you', ranked)),
          extra: [{ key: 'window', icon: 'hourglass', title: 'Extra row' }]
        })
      )
    );
    expect(view.container.querySelectorAll('li')).toHaveLength(3);
  });
});

describe('who can answer', () => {
  const proposal = (overrides: Partial<Parameters<typeof whoCanAnswer>[0]> = {}) => ({
    teams,
    can_approve: true,
    required_team_coverage_count: 1 as const,
    received_team_coverage_count: 0 as const,
    team_a_approval_count: 0,
    team_b_approval_count: 0,
    ...overrides
  });
  it('one yes from the viewer or their partner, in either pair', () => {
    expect(whoCanAnswer(proposal(), 'pedro')).toEqual({ code: 'pair', partner: 'Carlos' });
    expect(whoCanAnswer(proposal(), 'ana')).toEqual({ code: 'pair', partner: 'Tomás' });
  });
  it('one yes from each pair when the sender did not play', () => {
    const both = proposal({ required_team_coverage_count: 2 });
    for (const callerId of ['you', 'pedro'])
      expect(whoCanAnswer(both, callerId)).toEqual({ code: 'each_pair' });
  });
  it('the viewer’s yes confirms once the other pair said yes', () => {
    const second = { required_team_coverage_count: 2, received_team_coverage_count: 1 } as const;
    expect(whoCanAnswer(proposal({ ...second, team_a_approval_count: 1 }), 'pedro')).toEqual({
      code: 'yours'
    });
    expect(whoCanAnswer(proposal({ ...second, team_b_approval_count: 1 }), 'you')).toEqual({
      code: 'yours'
    });
  });
  it('says nothing without the server’s permission or to somebody who did not play', () => {
    expect(whoCanAnswer(proposal({ can_approve: false }), 'ana')).toBeNull();
    expect(whoCanAnswer(proposal(), 'admin')).toBeNull();
  });
});

describe('time', () => {
  const sent = '2026-10-01T12:00:00Z';
  const deadline = '2026-10-03T12:00:00Z';
  const at = (now: string) =>
    reviewClock({ submittedAt: sent, deadlineAt: deadline, now: Date.parse(now) });

  it('rounds the hours left up and keeps the hours passed between 0 and 48', () => {
    expect(at(sent)).toEqual({ hoursLeft: 48, hoursPassed: 0, elapsed: false, lastDay: false });
    expect(at('2026-10-02T18:00:00Z')).toEqual({
      hoursLeft: 18,
      hoursPassed: 30,
      elapsed: false,
      lastDay: true
    });
    expect(at('2026-10-03T11:59:00Z')).toMatchObject({ hoursLeft: 1, lastDay: true });
    expect(at(deadline)).toEqual({ hoursLeft: 0, hoursPassed: 48, elapsed: true, lastDay: false });
    expect(at('2026-10-09T12:00:00Z')).toMatchObject({ hoursLeft: 0, hoursPassed: 48 });
    expect(at('2026-09-30T12:00:00Z').hoursPassed).toBe(0);
  });
  it('counts real hours across a daylight saving change and shows the match’s zone', () => {
    // Madrid leaves summer time on 25 October 2026.
    const before = '2026-10-24T10:00:00Z';
    const after = '2026-10-26T10:00:00Z';
    expect(
      reviewClock({ submittedAt: before, deadlineAt: after, now: Date.parse(before) }).hoursLeft
    ).toBe(48);
    expect(formatResultMoment(before, 'en', 'Europe/Madrid')).toBe('Sat 24 Oct, 12:00');
    expect(formatResultMoment(after, 'en', 'Europe/Madrid')).toBe('Mon 26 Oct, 11:00');
    expect(formatResultMoment(after, 'en', 'Europe/Madrid', { short: true })).toBe('Mon 11:00');
  });
  it('ticks each minute from the server’s time, and starts again with a newer one', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    const hook = renderHook(({ asOf }) => useResultClock(asOf), { initialProps: { asOf: sent } });
    expect(hook.result.current).toBe(Date.parse(sent));
    act(() => void vi.advanceTimersByTime(120_000));
    expect(hook.result.current).toBe(Date.parse(sent) + 120_000);
    hook.rerender({ asOf: deadline });
    expect(hook.result.current).toBe(Date.parse(deadline));
  });
});

describe('phase', () => {
  const now = Date.parse('2026-10-02T12:00:00Z');
  const proposal = {
    proposal_id: 'p',
    version: 2,
    status: 'pending' as 'pending' | 'disputed' | 'confirmed',
    ranked_blocked: null,
    review_deadline_at: '2026-10-03T12:00:00Z'
  };
  const resolution = {
    proposal_id: 'p',
    candidate_version: 2,
    decision: 'void' as const,
    resolution_kind: 'first_confirmation' as const
  };

  it('follows the status, the block and the deadline', () => {
    expect(resultPhase(proposal, { now })).toBe('pending');
    expect(resultPhase(proposal, { now: Date.parse(proposal.review_deadline_at) })).toBe(
      'confirming'
    );
    expect(
      resultPhase(
        { ...proposal, ranked_blocked: { reason: 'membership', user_ids: [] } },
        { now: Date.parse('2026-10-09T12:00:00Z') }
      )
    ).toBe('ranked_blocked');
    expect(resultPhase({ ...proposal, status: 'disputed' }, { now })).toBe('disputed');
    expect(resultPhase({ ...proposal, status: 'confirmed' }, { now })).toBe('confirmed');
  });
  it('reads a voided first result, but not one corrected after the decision', () => {
    const disputed = { ...proposal, status: 'disputed' as const };
    expect(resultPhase(disputed, { now, resolutions: [resolution] })).toBe('voided');
    expect(resultPhase({ ...proposal, version: 3 }, { now, resolutions: [resolution] })).toBe(
      'pending'
    );
    expect(
      resultPhase(disputed, { now, resolutions: [{ ...resolution, decision: 'uphold' }] })
    ).toBe('disputed');
  });
  it('voids a confirmed result only once the void is applied', () => {
    const confirmed = { ...proposal, status: 'confirmed' as const };
    const amendment = (lifecycle: ResultAmendment['lifecycle']) => ({
      proposal_id: 'p',
      lifecycle,
      resolution: { decision: 'void' as const }
    });
    expect(
      resultPhase(confirmed, { now, amendments: [amendment('approved_pending_repair')] })
    ).toBe('confirmed');
    expect(resultPhase(confirmed, { now, amendments: [amendment('applied')] })).toBe('voided');
  });
});

it('turns control characters into one space', () => {
  expect(singleLine(' first\r\n\tsecond\n')).toBe('first second');
});

describe('server and browser', () => {
  it.each(supportedLocales)('write the same text at first render in %s', (locale) => {
    const tree = () =>
      createElement(
        I18nextProvider,
        { i18n: createI18n(locale) },
        createElement(MatchResultScoreboard, {
          proposal: { teams, sets: aWins },
          callerId: 'pedro',
          title: 'Padel Indoor',
          place: formatResultMoment('2026-09-28T08:30:00Z', locale, 'Europe/Madrid'),
          phase: 'not_sent'
        }),
        createElement(ResultMeaning, {
          meaning: resultMeaning({
            match: ranked,
            teams,
            sets: aWins,
            callerId: 'pedro',
            estimate: estimate(-0.06)
          })
        })
      );
    const server = document.createElement('div');
    server.innerHTML = renderToString(tree());
    const browser = render(tree()).container;
    expect(browser.textContent).toBe(server.textContent);
    expect(browser.textContent).not.toMatch(/matches\.|null|\{\{/);
  });
  it('draws the viewer’s pair first as "You", and nobody as "You" when neutral', () => {
    const board = (neutral: boolean) =>
      render(
        createElement(
          I18nextProvider,
          { i18n: createI18n('en') },
          createElement(MatchResultScoreboard, {
            proposal: { teams, sets: aWins },
            callerId: 'pedro',
            neutral
          })
        )
      ).container.querySelectorAll('tbody tr');
    expect(board(false)[0]!.textContent).toContain('YouCarlos Díaz');
    cleanup();
    expect(board(true)[0]!.textContent).toContain('Tomás RocaAna Martínez');
  });
});
