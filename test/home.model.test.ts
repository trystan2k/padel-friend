import { describe, expect, it } from 'vitest';
import {
  deriveActions,
  levelTrendOf,
  lineUpOf,
  mergeActivity,
  openPlacesOf,
  pickNearestUpcoming,
  rankMovement,
  resolveSelection,
  skillRankOf,
  sortCommunities
} from '../src/features/home/home-model';
import type {
  MatchRosterEntry,
  MyMatchRegistration
} from '../src/features/matches/match-registration-model';
import type { RatingHistoryItem } from '../src/features/player/rating-contracts';
import type { RatingLoad } from '../src/features/player/rating-view';
import type { PlayerRankTransition } from '../src/features/statistics/statistics-player-contracts';
import { makeMatchRpcListRow } from './helpers/match-fixtures';

const AS_OF = '2030-06-01T12:00:00.000Z';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

describe('community selection', () => {
  const communities = [
    { id: B, name: 'beta' },
    { id: A, name: 'Alpha' },
    { id: C, name: 'Alpha' }
  ];

  it('orders by name then id so the default is deterministic', () => {
    expect(sortCommunities(communities).map(({ id }) => id)).toEqual([A, C, B]);
    expect(sortCommunities([...communities].reverse()).map(({ id }) => id)).toEqual([A, C, B]);
  });

  it('uses the requested membership, else the first, else nothing', () => {
    expect(resolveSelection(communities, B)).toEqual({
      selectedId: B,
      requestedUnavailable: false
    });
    expect(resolveSelection(communities, null)).toEqual({
      selectedId: A,
      requestedUnavailable: false
    });
    expect(resolveSelection([], null)).toEqual({ selectedId: null, requestedUnavailable: false });
  });

  it('falls back without echoing a revoked or foreign selection', () => {
    const selection = resolveSelection(communities, '00000000-0000-4000-8000-0000000000ff');
    expect(selection).toEqual({ selectedId: A, requestedUnavailable: true });
    expect(resolveSelection([], B)).toEqual({ selectedId: null, requestedUnavailable: true });
  });
});

describe('nearest upcoming match', () => {
  const row = (overrides: Parameters<typeof makeMatchRpcListRow>[0]) =>
    makeMatchRpcListRow(overrides);

  it('orders by instant, never by localized date or text', () => {
    // 23:30 in Sao Paulo (UTC-3) is 02:30Z the next day; both rows are described by local clocks.
    const later = row({
      event_id: A,
      starts_at: '2030-06-01T14:00:00.000Z',
      timezone: 'Pacific/Kiritimati'
    });
    const sooner = row({
      event_id: B,
      starts_at: '2030-06-01T13:00:00.000Z',
      timezone: 'America/Sao_Paulo'
    });
    expect(pickNearestUpcoming([later, sooner], AS_OF)?.event_id).toBe(B);
  });

  it('breaks an exact instant tie by event id, whatever the input order', () => {
    const first = row({ event_id: A, starts_at: '2030-06-01T14:00:00.000Z' });
    const second = row({ event_id: B, starts_at: '2030-06-01T14:00:00.000Z' });
    expect(pickNearestUpcoming([second, first], AS_OF)?.event_id).toBe(A);
    expect(pickNearestUpcoming([first, second], AS_OF)?.event_id).toBe(A);
  });

  it('excludes past, cancelled, started and unreadable events', () => {
    const rows = [
      row({ event_id: A, starts_at: '2030-06-01T11:00:00.000Z' }),
      row({ event_id: B, starts_at: '2030-06-01T13:00:00.000Z', status: 'cancelled' }),
      row({ event_id: C, starts_at: '2030-06-01T13:30:00.000Z', is_past: true }),
      row({ event_id: '00000000-0000-4000-8000-0000000000d0', starts_at: 'not-a-date' })
    ];
    expect(pickNearestUpcoming(rows, AS_OF)).toBeNull();
    expect(pickNearestUpcoming([], AS_OF)).toBeNull();
  });

  it('treats the exact as-of instant as already started', () => {
    expect(pickNearestUpcoming([row({ event_id: A, starts_at: AS_OF })], AS_OF)).toBeNull();
  });
});

describe('rank movement', () => {
  it('reports direction and size, with position 1 as best', () => {
    expect(rankMovement(2, 5)).toEqual({ state: 'up', places: 3 });
    expect(rankMovement(6, 4)).toEqual({ state: 'down', places: 2 });
    expect(rankMovement(3, 3)).toEqual({ state: 'same' });
  });

  it('never manufactures a delta without a prior point', () => {
    expect(rankMovement(3, null)).toEqual({ state: 'new' });
    expect(rankMovement(3, undefined)).toEqual({ state: 'new' });
    expect(rankMovement(null, 3)).toBeNull();
  });
});

function transition(overrides: Partial<PlayerRankTransition>): PlayerRankTransition {
  return {
    communityId: A,
    effectiveFrom: '2030-05-01T00:00:00.000Z',
    status: 'ranked',
    position: 3,
    level: 3.1,
    reliability: 40,
    established: true,
    rankedMembers: 10,
    complete: true,
    ratingRevision: 1,
    source: 'ledger',
    ...overrides
  };
}

describe('skill rank from committed history', () => {
  it('has no rank without history', () => {
    expect(skillRankOf([])).toBeNull();
  });

  it('derives position and movement from the previous proven ranked point', () => {
    expect(
      skillRankOf([
        transition({ position: 2, effectiveFrom: '2030-05-03T00:00:00.000Z' }),
        transition({
          status: 'unrated',
          position: null,
          effectiveFrom: '2030-05-02T00:00:00.000Z'
        }),
        transition({ position: 4 })
      ])
    ).toEqual({
      status: 'ranked',
      position: 2,
      rankedMembers: 10,
      movement: { state: 'up', places: 2 }
    });
  });

  it('marks a first ranked point as a new entry', () => {
    expect(skillRankOf([transition({ position: 4 })])?.movement).toEqual({ state: 'new' });
  });

  it('shows no position for a point left incomplete by the old rule or an unranked latest point', () => {
    expect(skillRankOf([transition({ complete: false })])).toEqual({
      status: 'ranked',
      position: null,
      rankedMembers: null,
      movement: null
    });
    expect(skillRankOf([transition({ status: 'not_member', position: null })])?.status).toBe(
      'not_member'
    );
  });
});

function reviewable(review_deadline_at = '2030-06-02T10:00:00.000Z') {
  return {
    sets: [{ position: 1, team_a_games: 6, team_b_games: 4, completed: true }],
    submitted_by_name: 'Ana',
    review_deadline_at
  };
}

describe('actionable items', () => {
  const upcoming = (event_id: string, overrides: Parameters<typeof makeMatchRpcListRow>[0] = {}) =>
    makeMatchRpcListRow({ event_id, ...overrides });

  it('derives every kind from authoritative status and orders them by urgency', () => {
    const past = makeMatchRpcListRow({
      event_id: C,
      caller_badge: 'playing',
      is_past: true,
      result_summary: {
        ...makeMatchRpcListRow().result_summary,
        pending_group_count: 2
      }
    });
    const items = deriveActions(
      [
        upcoming(A, { caller_badge: 'reserve', starts_at: '2030-06-02T10:00:00.000Z' }),
        upcoming(B, { caller_badge: 'reconfirmation_required' }),
        upcoming('00000000-0000-4000-8000-0000000000e1', { caller_badge: 'creator' })
      ],
      [past],
      new Map([['00000000-0000-4000-8000-0000000000e1', 3]]),
      new Map([[C, [reviewable(), reviewable()]]])
    );
    expect(items.map(({ kind, count }) => [kind, count])).toEqual([
      ['result_review', 2],
      ['reconfirmation', null],
      ['organizer_requests', 3],
      ['group_filling', null]
    ]);
  });

  it('ranks a filling group and a reserve queue alike, by start', () => {
    const waiting = { caller_badge: 'reserve' as const, playing_count: 4 };
    const items = deriveActions(
      [
        upcoming(A, {
          ...waiting,
          maximum_registrations: 8,
          starts_at: '2030-06-03T10:00:00.000Z'
        }),
        upcoming(B, {
          ...waiting,
          maximum_registrations: 7,
          starts_at: '2030-06-02T10:00:00.000Z'
        })
      ],
      [],
      new Map(),
      new Map()
    );
    expect(items.map(({ kind, event_id }) => [kind, event_id])).toEqual([
      ['reserve_standby', B],
      ['group_filling', A]
    ]);
  });

  it('ignores cancelled events, zero requests and non-participant past events', () => {
    const past = makeMatchRpcListRow({
      event_id: C,
      caller_badge: 'invited',
      result_summary: { ...makeMatchRpcListRow().result_summary, pending_group_count: 1 }
    });
    expect(
      deriveActions(
        [
          upcoming(A, { caller_badge: 'reconfirmation_required', status: 'cancelled' }),
          upcoming(B, { caller_badge: 'creator' })
        ],
        [past],
        new Map([[B, 0]]),
        new Map([[C, [reviewable()]]])
      )
    ).toEqual([]);
  });

  it('omits result review when the caller is not an eligible reviewer', () => {
    const past = makeMatchRpcListRow({
      event_id: C,
      caller_badge: 'playing',
      is_past: true,
      result_summary: { ...makeMatchRpcListRow().result_summary, pending_group_count: 2 }
    });
    expect(deriveActions([], [past], new Map(), new Map())).toEqual([]);
    expect(deriveActions([], [past], new Map(), new Map([[C, []]]))).toEqual([]);
    expect(deriveActions([], [past], new Map(), new Map([[C, [reviewable()]]]))).toMatchObject([
      { kind: 'result_review', count: 1 }
    ]);
  });

  describe('result review detail', () => {
    const past = makeMatchRpcListRow({
      event_id: C,
      caller_badge: 'playing',
      is_past: true,
      result_summary: { ...makeMatchRpcListRow().result_summary, pending_group_count: 2 }
    });
    const review = (proposals: ReturnType<typeof reviewable>[]) =>
      deriveActions([], [past], new Map(), new Map([[C, proposals]]))[0];

    it('carries score, submitter and deadline for exactly one result', () => {
      const one = reviewable();
      expect(review([one])).toMatchObject({
        count: 1,
        review: { sets: one.sets, submitter_name: 'Ana' },
        deadline_at: one.review_deadline_at
      });
    });

    it('keeps the count and the earliest deadline for several results', () => {
      expect(
        review([
          reviewable('2030-06-03T12:00:00.000Z'),
          reviewable('2030-06-02T12:00:00+00:00'),
          reviewable('2030-06-04T12:00:00.000Z')
        ])
      ).toMatchObject({ count: 3, review: null, deadline_at: '2030-06-02T12:00:00+00:00' });
    });
  });
});

/** A roster of `count` registrations in the server's shape: full groups play, the rest wait. */
function roster(count: number): MatchRosterEntry[] {
  const playing = Math.floor(count / 4) * 4;
  return Array.from({ length: count }, (_, index) => ({
    display_name: index === 1 ? null : `Player ${index + 1}`,
    display_level: index === 1 ? null : 3 + index / 10,
    is_provisional: index === 2,
    participation: index < playing ? 'playing' : 'reserve',
    group_number: index < playing ? Math.floor(index / 4) + 1 : null,
    reserve_position: index < playing ? null : index - playing + 1,
    registration_source: 'member',
    // Gaps are real: an accepted order is never reused after somebody leaves.
    accepted_order: (index + 1) * 10
  }));
}

const accepted = (accepted_order: number): MyMatchRegistration => ({
  state: 'accepted',
  event_id: A,
  participation: 'playing',
  accepted_order,
  position: 1,
  registration_source: 'member',
  requested_at: null,
  approved_at: null,
  accepted_at: AS_OF
});

describe('next match line-up', () => {
  it.each([
    [4, 10, 1, ['Player 1', null, 'Player 3', 'Player 4']],
    [5, 40, 1, ['Player 1', null, 'Player 3', 'Player 4']],
    [8, 50, 2, ['Player 5', 'Player 6', 'Player 7', 'Player 8']]
  ])('gives the own group of four of %i registrations', (count, order, group, names) => {
    const lineUp = lineUpOf(roster(count), accepted(order));
    expect(lineUp).toMatchObject({ status: 'playing', group });
    if (lineUp.status !== 'playing') return;
    expect(lineUp.players.map(({ display_name }) => display_name)).toEqual(names);
    expect(lineUp.players.filter(({ is_self }) => is_self)).toHaveLength(1);
    expect(lineUp.players.map(({ pair }) => pair)).toEqual([null, null, null, null]);
  });

  it('copies the planned team into the pair', () => {
    const paired = roster(4).map((entry, index) => ({
      ...entry,
      planned_team: index % 2 ? ('team_b' as const) : ('team_a' as const)
    }));
    const lineUp = lineUpOf(paired, accepted(30));
    expect(lineUp.status === 'playing' && lineUp.players.map(({ pair }) => pair)).toEqual([
      'team_a',
      'team_b',
      'team_a',
      'team_b'
    ]);
  });

  it('projects level and provisional flag, and no identifier', () => {
    const lineUp = lineUpOf(roster(4), accepted(30));
    expect(lineUp.status === 'playing' && lineUp.players[2]).toEqual({
      display_name: 'Player 3',
      level: 3.2,
      is_provisional: true,
      is_self: true,
      pair: null
    });
  });

  it.each([
    [1, 10, 1],
    [3, 30, 3],
    [5, 50, 1]
  ])('gives the reserve position with %i registrations', (count, order, position) => {
    expect(lineUpOf(roster(count), accepted(order))).toEqual({ status: 'reserve', position });
  });

  it('gives no group to a caller who is not registered or must reconfirm', () => {
    const reconfirm: MyMatchRegistration = {
      state: 'reconfirmation_required',
      event_id: A,
      attempt_id: B,
      accepted_order: 10,
      accepted_at: AS_OF,
      required_generation: 1,
      confirmed_generation: 0,
      registration_source: 'member',
      registration_cutoff_at: AS_OF
    };
    for (const registration of [{ state: 'none' } as const, reconfirm])
      expect(lineUpOf(roster(4), registration)).toEqual({ status: 'not_registered' });
  });

  it('is unavailable on a failed read or a roster that does not show a full own group', () => {
    const unavailable = { status: 'unavailable' };
    expect(lineUpOf(null, accepted(10))).toEqual(unavailable);
    expect(lineUpOf(roster(4), null)).toEqual(unavailable);
    expect(lineUpOf(roster(4), accepted(999))).toEqual(unavailable);
    expect(lineUpOf(roster(4).slice(0, 3), accepted(10))).toEqual(unavailable);
  });
});

describe('a reserve after the registration cutoff', () => {
  it('is not playing, never queued', () => {
    const rows = roster(5).map((entry) =>
      entry.participation === 'reserve'
        ? { ...entry, participation: 'reserve_not_playing' as const }
        : entry
    );
    expect(lineUpOf(rows, accepted(50))).toEqual({ status: 'not_playing' });
    const row = makeMatchRpcListRow({ caller_badge: 'reserve_not_playing' });
    expect(deriveActions([row], [], new Map(), new Map())).toEqual([]);
  });
});

describe('open places', () => {
  const row = (overrides: Parameters<typeof makeMatchRpcListRow>[0] = {}) =>
    makeMatchRpcListRow({
      status: 'open',
      registration_open: true,
      caller_eligibility: 'member',
      caller_requires_approval: false,
      caller_badge: null,
      playing_count: 4,
      reserve_count: 1,
      maximum_registrations: null,
      ...overrides
    });

  it('keeps only matches the caller can join and has no part in', () => {
    const rows = [
      row({ event_id: A }),
      row({ status: 'cancelled' }),
      row({ registration_open: false }),
      row({ caller_eligibility: 'out_of_range' }),
      row({ caller_eligibility: 'nonmember' }),
      row({ caller_eligibility: 'ranked_members_only' }),
      row({ caller_eligibility: null }),
      row({ caller_requires_approval: true }),
      row({ caller_badge: 'playing' }),
      row({ caller_badge: 'reserve' }),
      row({ caller_badge: 'invited' }),
      row({ caller_badge: 'reconfirmation_required' })
    ];
    expect(openPlacesOf(rows)).toEqual([
      {
        event_id: A,
        venue_name: rows[0]!.venue_name,
        starts_at: rows[0]!.starts_at,
        timezone: rows[0]!.timezone,
        seats: { kind: 'more_to_play', count: 3 }
      }
    ]);
  });

  const toPlay = (count: number) => ({ kind: 'more_to_play', count });
  const left = (count: number) => ({ kind: 'places_left', count });
  it.each([
    [0, 0, null, toPlay(4)],
    [4, 0, null, toPlay(4)],
    [4, 0, 8, left(4)],
    [4, 1, 7, null],
    [4, 3, 11, left(1)],
    [8, 2, 15, left(2)]
  ])(
    'counts the places with %i playing, %i waiting and a maximum of %s',
    (playing_count, reserve_count, maximum_registrations, seats) => {
      // `more_needed` is deliberately wrong: it is not a source for places left.
      const counts = { playing_count, reserve_count, maximum_registrations };
      const accepted_count = playing_count + reserve_count;
      expect(openPlacesOf([row({ ...counts, accepted_count, more_needed: 9 })])[0]!.seats).toEqual(
        seats
      );
    }
  );
});

describe('level trend', () => {
  const point = (ordinal: number) => ({
    ordinal,
    kind: 'match' as const,
    event_id: A,
    game_group_id: A,
    played_at: AS_OF,
    display_level: ordinal / 10
  });
  const view = (items: unknown[], points = 12, resolution = 'event') =>
    // Only the parts the trend reads are modelled.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    ({
      status: 'ok',
      progress: { resolution, points: Array.from({ length: points }, (_, i) => point(i + 1)) },
      history: { items }
    }) as unknown as RatingLoad;

  it('takes the last ten points and the newest match delta, skipping adjustments', () => {
    const trend = levelTrendOf(
      view([
        { kind: 'adjustment' },
        { kind: 'match', applied_delta: -0.12 },
        { kind: 'match', applied_delta: 0.3 }
      ])
    );
    expect(trend?.points.map(({ ordinal }) => ordinal)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(trend).toMatchObject({ sampled: false, last_delta: -0.12 });
  });

  it('reports a sampled series and no delta without a match in the first page', () => {
    expect(levelTrendOf(view([{ kind: 'adjustment' }], 0, 'sampled'))).toEqual({
      points: [],
      sampled: true,
      last_delta: null
    });
  });

  it('is null when the rating read failed or its revision moved', () => {
    expect(levelTrendOf({ status: 'error', code: 'unavailable' })).toBeNull();
    expect(levelTrendOf({ status: 'error', code: 'stale_revision' })).toBeNull();
  });
});

describe('recent activity', () => {
  const match: RatingHistoryItem = {
    kind: 'match',
    game_group_id: A,
    match_event_id: B,
    game_group_number: 1,
    played_at: '2030-05-10T00:00:00.000Z',
    classification: 'team_a',
    team: 'team_a',
    outcome_value: 1,
    expected_score: 0.5,
    before_display_level: 3,
    after_display_level: 3.2,
    applied_delta: 0.2,
    clamped: false,
    before_reliability_percent: 30,
    after_reliability_percent: 35,
    after_confirmed_groups: 1,
    calculation_revision: 1,
    recalculated: false
  };
  const adjustment: RatingHistoryItem = {
    kind: 'adjustment',
    adjustment_id: A,
    level_review_request_id: B,
    event_type: 'ADMIN_REVIEW_ADJUSTMENT',
    effective_at: '2030-05-12T00:00:00.000Z',
    reason: 'x',
    outcome: 'approved',
    before_display_level: 3.2,
    after_display_level: 3.6,
    before_reliability_percent: 35,
    after_reliability_percent: 35,
    reliability_changed: false,
    after_confirmed_groups: 1,
    calculation_revision: 2
  };

  it('merges committed ledger and rank changes newest first, bounded', () => {
    const items = mergeActivity(
      [match, adjustment],
      [
        transition({ position: 2, effectiveFrom: '2030-05-11T00:00:00.000Z' }),
        transition({ position: 5, effectiveFrom: '2030-05-01T00:00:00.000Z' })
      ]
    );
    expect(items.map(({ kind, at }) => [kind, at])).toEqual([
      ['adjustment', '2030-05-12T00:00:00.000Z'],
      ['rank', '2030-05-11T00:00:00.000Z'],
      ['rating', '2030-05-10T00:00:00.000Z'],
      ['rank', '2030-05-01T00:00:00.000Z']
    ]);
    expect(items[1]).toMatchObject({ position: 2, previous: 5 });
    expect(items[3]).toMatchObject({ position: 5, previous: null });
  });

  it('skips unchanged, unrated and unproven rank points', () => {
    expect(
      mergeActivity(
        [],
        [
          transition({ position: 3, effectiveFrom: '2030-05-03T00:00:00.000Z' }),
          transition({ complete: false, effectiveFrom: '2030-05-02T00:00:00.000Z' }),
          transition({
            status: 'unrated',
            position: null,
            effectiveFrom: '2030-05-02T00:00:00.000Z'
          }),
          transition({ position: 3 })
        ]
      ).map(({ kind, at }) => [kind, at])
    ).toEqual([['rank', '2030-05-01T00:00:00.000Z']]);
  });

  it('drops the oldest ranked point of a truncated page instead of calling it a new entry', () => {
    const page = [
      transition({ position: 2, effectiveFrom: '2030-05-11T00:00:00.000Z' }),
      transition({ position: 5, effectiveFrom: '2030-05-01T00:00:00.000Z' })
    ];
    expect(mergeActivity([], page, true).map(({ at }) => at)).toEqual(['2030-05-11T00:00:00.000Z']);
  });

  it('caps the list', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      ...match,
      played_at: `2030-05-${String(10 + index).padStart(2, '0')}T00:00:00.000Z`
    }));
    expect(mergeActivity(many, [])).toHaveLength(5);
  });
});
