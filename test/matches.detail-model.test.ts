import { describe, expect, it } from 'vitest';
import {
  averageLevel,
  forecastPlace,
  groupAverage,
  heroGroup,
  matchFacts,
  matchInsight,
  ownGroup,
  rosterGroups,
  rosterMissing,
  signUpClosed,
  type MatchGroup
} from '../src/features/matches/match-detail-model';
import type { ManagementParticipant } from '../src/features/matches/match-management-model';
import { seatSummary } from '../src/features/matches/match-model';
import type { MatchRosterEntry } from '../src/features/matches/match-registration-model';
import { makeMatchDetail, matchCountScenario } from './helpers/match-fixtures';

/** The roster as the server lists it: complete fours play, the rest wait. */
function roster(count: number, closed = false, levels: (number | null)[] = []) {
  const playing = Math.floor(count / 4) * 4;
  return Array.from({ length: count }, (_, index): MatchRosterEntry => {
    const plays = index < playing;
    return {
      display_name: `Player ${index + 1}`,
      display_level: index < levels.length ? levels[index]! : 3.5,
      is_provisional: false,
      participation: plays ? 'playing' : closed ? 'reserve_not_playing' : 'reserve',
      group_number: plays ? Math.floor(index / 4) + 1 : null,
      reserve_position: plays ? null : index - playing + 1,
      registration_source: 'member',
      accepted_order: index + 1
    };
  });
}

const groupsOf = (count: number, maximum: number | null, closed = false) =>
  rosterGroups({ roster: roster(count, closed), accepted: count, maximum, closed });

const participant = (
  order: number,
  overrides: Partial<ManagementParticipant> = {}
): ManagementParticipant => ({
  registration_id: `registration-${order}`,
  attempt_id: `attempt-${order}`,
  user_id: `user-${order}`,
  lifecycle: 'accepted',
  display_name: `Player ${order}`,
  display_level: 3,
  is_provisional: false,
  participation: 'playing',
  accepted_order: order,
  ...overrides
});

const counts = (accepted: number, maximum: number | null) => ({
  ...matchCountScenario({ accepted }),
  maximum_registrations: maximum
});

describe('groups and queue', () => {
  const maximums = [null, 4, 8, 10, 11, 12] as const;
  const cases = maximums.flatMap((maximum) =>
    Array.from({ length: 13 }, (_, count) => [count, maximum] as const).filter(
      ([count]) => maximum === null || count <= maximum
    )
  );

  it.each(cases)('%i registrations under a maximum of %s', (count, maximum) => {
    const groups = groupsOf(count, maximum);
    const complete = Math.floor(count / 4);
    const rest = count % 4;
    const fits = maximum === null || complete * 4 + 4 <= maximum;
    expect(groups.complete.map((group) => group.players.length)).toEqual(Array(complete).fill(4));
    expect(groups.filling?.number ?? null).toBe(fits ? complete + 1 : null);
    expect(groups.filling?.players.length ?? 0).toBe(fits ? rest : 0);
    expect(groups.filling?.placesLeft ?? null).toBe(fits ? 4 - rest : null);
    expect(groups.queue.map((player) => player.reserve_position)).toEqual(
      fits ? [] : Array.from({ length: rest }, (_, index) => index + 1)
    );
    expect(groups.notPlaying).toEqual([]);
  });

  it.each(cases)('shows %i registrations under %s as the match card does', (count, maximum) => {
    const { playing_count: playing, reserve_count: reserve } = counts(count, maximum);
    const card = seatSummary({
      cancelled: false,
      playing,
      reserve,
      accepted: count,
      maximum,
      registrationOpen: maximum === null || count < maximum,
      participation: null
    });
    const { filling } = groupsOf(count, maximum);
    const onCard = card && 'count' in card.label ? [card.taken, card.label.count] : null;
    expect(filling && [filling.players.length, filling.placesLeft]).toEqual(onCard);
  });

  it.each([
    [6, 8],
    [10, 11]
  ])('lists %i registrations as not playing once sign-up is closed', (count, maximum) => {
    const groups = groupsOf(count, maximum, true);
    expect(groups.filling).toBeNull();
    expect(groups.queue).toEqual([]);
    expect(groups.notPlaying.map((player) => player.accepted_order)).toEqual([count - 1, count]);
  });

  it.each([
    [8, 8],
    [8, 10]
  ])(
    'holds the places of pending consents: %i accepted under a maximum of %i',
    (accepted, maximum) => {
      const input = { roster: roster(6), accepted, maximum, closed: false };
      // A newcomer can't join that group; the two waiting players still see their own.
      const newcomer = rosterGroups(input);
      expect(newcomer.filling).toBeNull();
      expect(newcomer.queue).toHaveLength(2);
      expect(heroGroup(newcomer, null)?.number).toBe(1);
      const waiting = rosterGroups({ ...input, callerOrder: 6 });
      expect(waiting.filling).toMatchObject({ number: 2, placesLeft: 2 });
      expect(waiting.queue).toEqual([]);
    }
  );

  // What the card says, and what the page must say with it: a place in Group 2 or in the queue.
  it.each([
    [0, 8, 8, null],
    [0, 8, 10, 'reserve'],
    [1, 8, 10, 'reserve'],
    [2, 8, 10, 'reserve'],
    [3, 8, 10, 'reserve'],
    [2, 7, 8, 'group'],
    [2, 8, 12, 'group'],
    [2, 8, null, 'group']
  ] as const)(
    'agrees with the card for %i waiting, %i accepted and a maximum of %s',
    (reserve, accepted, maximum, place) => {
      const card = seatSummary({
        cancelled: false,
        playing: 4,
        reserve,
        accepted,
        maximum,
        registrationOpen: true,
        participation: null
      })!;
      const groups = rosterGroups({
        roster: roster(4 + reserve),
        accepted,
        maximum,
        closed: false
      });
      const forecast = forecastPlace(
        makeMatchDetail({
          accepted_count: accepted,
          playing_count: 4,
          reserve_count: reserve,
          maximum_registrations: maximum,
          registration_open: accepted !== maximum
        })
      );
      expect(forecast?.kind ?? null).toBe(place);
      // A count of places on the card is the hero's group and number; otherwise there is none.
      const free = 'count' in card.label ? card.label.count : null;
      expect(free).toBe(place === 'group' ? 4 - reserve : null);
      expect(groups.filling?.placesLeft ?? null).toBe(free);
      expect(heroGroup(groups, null)?.number).toBe(place === 'group' ? 2 : 1);
    }
  );

  it('adds the players only the organizer reads and lists pending consents apart', () => {
    const pending = participant(5, {
      participation: null,
      required_generation: 1,
      confirmed_generation: 0
    });
    const participants = [1, 2, 3, 4]
      .map((order) => participant(order))
      .concat(pending, participant(6, { participation: 'reserve' }));
    const groups = rosterGroups({
      roster: [],
      participants,
      accepted: 6,
      maximum: null,
      closed: false
    });
    expect(groups.complete).toHaveLength(1);
    expect(groups.filling?.players.map((player) => player.accepted_order)).toEqual([6]);
    expect(groups.awaiting).toEqual([pending]);
  });

  it('closes sign-up at the cutoff and at the start, not at the limit', () => {
    const event = {
      is_past: false,
      as_of: '2030-06-01T12:00:00.000Z',
      registration_cutoff_at: '2030-06-02T12:00:00.000Z'
    };
    expect(signUpClosed(event)).toBe(false);
    expect(signUpClosed({ ...event, is_past: true })).toBe(true);
    expect(signUpClosed({ ...event, registration_cutoff_at: event.as_of })).toBe(true);
  });
});

describe('hero group', () => {
  it('prefers the own group, then the filling one, then Group 1', () => {
    expect(heroGroup(groupsOf(10, null), 6)?.number).toBe(2);
    expect(heroGroup(groupsOf(10, null), 9)?.number).toBe(3);
    expect(heroGroup(groupsOf(10, null), null)?.number).toBe(3);
    expect(heroGroup(groupsOf(8, null), null)).toMatchObject({ number: 3, players: [] });
    expect(heroGroup(groupsOf(10, 11), null)?.number).toBe(1);
  });

  it('has none when no four can exist', () => {
    expect(heroGroup(groupsOf(2, 3), 1)).toBeNull();
    expect(heroGroup(groupsOf(3, null, true), null)).toBeNull();
    expect(ownGroup(groupsOf(10, 11), 9)).toBeNull();
  });
});

describe('forecast place', () => {
  const forecast = (
    accepted: number,
    maximum: number | null,
    overrides: Parameters<typeof makeMatchDetail>[0] = {}
  ) => forecastPlace(makeMatchDetail({ ...counts(accepted, maximum), ...overrides }));

  it.each([
    [1, null, { kind: 'group', group: 1 }],
    [4, 8, { kind: 'group', group: 2 }],
    [6, 8, { kind: 'group', group: 2 }],
    [8, 10, { kind: 'reserve', position: 1 }],
    [10, 11, { kind: 'reserve', position: 3 }],
    [2, 3, { kind: 'reserve', position: 3 }],
    [8, 8, null]
  ])('with %i of %s', (accepted, maximum, expected) => {
    expect(forecast(accepted, maximum)).toEqual(expected);
  });

  it('keeps the places of pending consents, as the card does', () => {
    const held = { maximum_registrations: 10, accepted_count: 9, playing_count: 4 };
    expect(forecastPlace(makeMatchDetail({ ...held, reserve_count: 3 }))).toEqual({
      kind: 'reserve',
      position: 4
    });
  });

  it.each([{ status: 'cancelled' as const }, { is_past: true }, { registration_open: false }])(
    'has none for %o',
    (overrides) => {
      expect(forecast(1, null, overrides)).toBeNull();
    }
  );
});

describe('averages', () => {
  it('rounds in hundredths', () => {
    expect(averageLevel([3.78, 3.55, 4.05, 3.4])).toBe(3.7);
  });

  it('shows none with a missing level or nobody', () => {
    expect(averageLevel([3.5, null])).toBeNull();
    expect(averageLevel([])).toBeNull();
    const [group] = rosterGroups({
      roster: roster(4, false, [null]),
      accepted: 4,
      maximum: 4,
      closed: false
    }).complete;
    expect(groupAverage(group!)).toBeNull();
  });
});

describe('insight line', () => {
  const group = (levels: (number | null)[], teams: ('team_a' | 'team_b')[] = []): MatchGroup => ({
    number: 1,
    complete: levels.length === 4,
    placesLeft: 4 - levels.length,
    players: roster(levels.length, false, levels).map((player, index) => ({
      ...player,
      ...(teams[index] && { planned_team: teams[index] })
    }))
  });
  const base: Parameters<typeof matchInsight>[0] = {
    friendly: false,
    callerLevel: 3.82,
    own: null,
    hero: null,
    forecast: null,
    canAct: false,
    registrationOpen: true,
    waiting: 0
  };
  const joining = { forecast: { kind: 'group', group: 1 }, canAct: true } as const;
  const queued = { forecast: { kind: 'reserve', position: 3 }, canAct: true } as const;
  const full = group([3.78, 3.55, 4.05, 3.4]);
  const paired = group([3, 3, 4, 4], ['team_a', 'team_b', 'team_a', 'team_b']);

  it('shows the balance of set pairs, also in a friendly match', () => {
    expect(matchInsight({ ...base, own: paired, hero: paired, friendly: true })).toEqual({
      kind: 'balance',
      balance: { teamA: 3.5, teamB: 3.5, overall: 3.5, even: true }
    });
    const unrated = group([3, null, 4, 4], ['team_a', 'team_b', 'team_a', 'team_b']);
    expect(matchInsight({ ...base, own: unrated })).toBeNull();
  });

  it("shows the average of the caller's group, never in a friendly match", () => {
    expect(matchInsight({ ...base, own: full })).toEqual({ kind: 'your_group', average: 3.7 });
    expect(matchInsight({ ...base, own: full, friendly: true })).toBeNull();
  });

  it('shows the average with the caller for a filling group', () => {
    expect(matchInsight({ ...base, ...joining, hero: group([3.8, 3.9]) })).toEqual({
      kind: 'with_you',
      average: 3.84
    });
  });

  it.each([
    ['a friendly match', { friendly: true }],
    ['a caller without a level', { callerLevel: null }]
  ])('says the court fills for %s', (_name, overrides) => {
    const line = (levels: number[]) =>
      matchInsight({ ...base, ...joining, ...overrides, hero: group(levels) });
    expect(line([3, 3, 3])).toEqual({ kind: 'fill', others: 0 });
    expect(line([3, 3])).toEqual({ kind: 'fill', others: 1 });
    expect(line([3])).toBeNull();
  });

  it('says the match is full only to a caller who can act', () => {
    expect(matchInsight({ ...base, ...queued, hero: full, waiting: 2 })).toEqual({
      kind: 'queue_only',
      waiting: 2
    });
    expect(matchInsight({ ...base, ...queued, canAct: false, hero: full })?.kind).toBe(
      'close_to_you'
    );
  });

  it('compares another complete group with the caller while registration is open', () => {
    const line = (callerLevel: number, registrationOpen = true) =>
      matchInsight({ ...base, hero: full, callerLevel, registrationOpen });
    expect(line(3.95)).toEqual({ kind: 'close_to_you', average: 3.7, level: 3.95 });
    expect(line(3.96)).toEqual({ kind: 'group_average', average: 3.7 });
    expect(line(3.82, false)).toEqual({ kind: 'group_average', average: 3.7 });
  });

  it('shows no line otherwise', () => {
    expect(matchInsight(base)).toBeNull();
    expect(matchInsight({ ...base, hero: group([null, 3, 3, 3]) })).toBeNull();
    expect(matchInsight({ ...base, hero: full, friendly: true })).toBeNull();
  });
});

describe('facts', () => {
  it('lists level, price and closing time', () => {
    const event = makeMatchDetail({
      restriction_enabled: true,
      min_level: 3,
      max_level: 4,
      price_minor: 1200,
      currency: 'EUR'
    });
    expect(matchFacts(event)).toEqual({
      level: { min: 3, max: 4 },
      price: { minor: 1200, currency: 'EUR' },
      last: { kind: 'closes', at: event.registration_cutoff_at }
    });
  });

  it('shows any level, no price, and the players once nobody can sign up', () => {
    expect(
      matchFacts(
        makeMatchDetail({ registration_open: false, ...matchCountScenario({ accepted: 9 }) })
      )
    ).toEqual({ level: null, price: null, last: { kind: 'players', count: 8 } });
  });
});

describe('roster status', () => {
  it('treats an empty list with seated players as missing', () => {
    expect(rosterMissing([], { accepted_count: 1 })).toBe(true);
    expect(rosterMissing([], { accepted_count: 0 })).toBe(false);
    expect(rosterMissing([], { accepted_count: 1, reconfirmation_required_count: 1 })).toBe(false);
    expect(rosterMissing(roster(1), { accepted_count: 1 })).toBe(false);
  });
});
