import { describe, expect, it } from 'vitest';
import type { LeagueNextMatch } from '../src/features/leagues/league-contracts';
import { leagueHeadline } from '../src/features/leagues/league-headline';

type Record4 = [wins: number, losses: number, setsWon: number, setsLost: number];

/** A table in the real order, places shared on equal records. */
function table(records: Record<string, Record4>) {
  const key = ([w, l, sw, sl]: Record4) => [-w, l, sl - sw, -sw];
  const compare = (a: Record4, b: Record4) =>
    key(a).reduce((found, value, index) => found || value - key(b)[index]!, 0);
  const rows = Object.entries(records).sort(([, a], [, b]) => compare(a, b));
  return rows.map(([name, record]) => ({
    user_id: name,
    display_name: name,
    position: 1 + rows.filter(([, other]) => compare(other, record) < 0).length,
    matches: record[0] + record[1],
    wins: record[0],
    losses: record[1],
    sets_won: record[2],
    sets_lost: record[3]
  }));
}

/** "me" and "pat" against the opponents. */
function next(opponents: [string, string], teams = true): LeagueNextMatch {
  return {
    event_id: 'event',
    starts_at: '2031-01-01T18:00:00.000000Z',
    timezone: 'UTC',
    venue_name: 'Court',
    own_team: teams ? 'team_a' : null,
    players: ['pat', ...opponents].map((name, index) => ({
      player_id: name,
      display_name: name,
      team: teams ? (index === 0 ? 'team_a' : 'team_b') : null
    }))
  };
}

const headline = (records: Record<string, Record4>, nextMatch: LeagueNextMatch | null = null) =>
  leagueHeadline({ entries: table(records), userId: 'me', nextMatch });

describe('leagueHeadline', () => {
  it('names the League to someone outside the table', () => {
    expect(headline({ ana: [1, 0, 2, 0] })).toEqual({ kind: 'not_in_league' });
  });

  it('says nobody has played while every record is empty', () => {
    expect(headline({ me: [0, 0, 0, 0], ana: [0, 0, 0, 0] })).toEqual({ kind: 'no_results' });
  });

  it('asks a player without matches to play, wherever the empty record ranks', () => {
    expect(headline({ me: [0, 0, 0, 0], ana: [1, 0, 2, 0], bo: [0, 1, 0, 2] })).toEqual({
      kind: 'first_match'
    });
  });

  it('counts the wins a sole leader is ahead by, which can be none', () => {
    expect(headline({ me: [3, 0, 6, 0], ana: [2, 1, 4, 2] })).toEqual({ kind: 'leads', wins: 1 });
    expect(headline({ me: [2, 0, 4, 0], ana: [2, 1, 5, 2] })).toEqual({ kind: 'leads', wins: 0 });
  });

  it('says first place is shared before anything about the next match', () => {
    expect(headline({ me: [1, 0, 2, 0], ana: [1, 0, 2, 0] }, next(['ana', 'bo']))).toEqual({
      kind: 'shares_lead'
    });
  });

  it('says any win leads when the narrow one already does', () => {
    expect(
      headline(
        { me: [2, 1, 4, 2], carlos: [2, 0, 4, 0], pat: [0, 1, 0, 2], dan: [0, 2, 0, 4] },
        next(['carlos', 'dan'])
      )
    ).toEqual({ kind: 'beat', name: 'carlos', leads: true, anyWin: true });
  });

  it('asks for a 2–0 when only that leads, counting the loss the opponent takes', () => {
    // After 2–1: me 2-1 5:3 (+2), carlos 2-1 5:2 (+3). After 2–0: me 2-1 5:2, carlos 2-1 4:2.
    expect(
      headline(
        { me: [1, 1, 3, 2], carlos: [2, 0, 4, 0], pat: [0, 1, 0, 2], dan: [0, 2, 0, 4] },
        next(['carlos', 'dan'])
      )
    ).toEqual({ kind: 'beat', name: 'carlos', leads: true, anyWin: false });
  });

  it.each([
    ['more wins elsewhere', { bo: [3, 0, 6, 0], carlos: [2, 0, 4, 0], me: [0, 1, 0, 2] }],
    ['fewer losses', { carlos: [3, 0, 6, 0], me: [2, 2, 4, 4] }],
    // Both end on two wins and one loss; the sets decide.
    ['set difference', { carlos: [2, 0, 12, 0], me: [1, 1, 2, 3] }],
    ['sets won', { carlos: [2, 0, 6, 2], me: [1, 1, 2, 2] }]
  ] satisfies [string, Record<string, Record4>][])(
    'never promises a lead the order denies: %s',
    (_rule, records) => {
      const result = headline(records, next(['carlos', 'dan']));
      expect(result).not.toMatchObject({ leads: true });
    }
  );

  it('does not promise a lead that the partner would share', () => {
    expect(
      headline(
        { carlos: [2, 0, 4, 0], me: [1, 0, 2, 0], pat: [1, 0, 2, 0] },
        next(['carlos', 'dan'])
      )
    ).toEqual({ kind: 'beat', name: 'carlos', leads: false, anyWin: true });
  });

  it('says a win passes the player one place ahead without saying it leads', () => {
    expect(
      headline(
        { bo: [5, 0, 10, 0], carlos: [2, 0, 4, 0], me: [2, 1, 4, 2] },
        next(['carlos', 'dan'])
      )
    ).toEqual({ kind: 'beat', name: 'carlos', leads: false, anyWin: true });
  });

  const chasing: Record<string, Record4> = { sofia: [2, 0, 4, 0], me: [1, 0, 2, 0] };
  it.each([
    ['there is no next match', null],
    ['the pairs are not set', next(['sofia', 'dan'], false)],
    ['the player ahead is not in it', next(['bo', 'dan'])],
    [
      'the player ahead is the partner',
      {
        ...next(['bo', 'dan']),
        players: next(['bo', 'dan']).players.map((player, index) =>
          index === 0 ? { ...player, player_id: 'sofia' } : player
        )
      }
    ],
    [
      'the group is not full',
      { ...next(['sofia', 'dan']), players: next(['sofia', 'dan']).players.slice(1) }
    ]
  ])('says how far behind the viewer is when %s', (_case, nextMatch) => {
    expect(headline(chasing, nextMatch)).toEqual({ kind: 'behind', name: 'sofia', wins: 1 });
  });

  it('is level on wins, not ahead by a distance, when a tie rule separates the two', () => {
    expect(headline({ sofia: [1, 0, 2, 0], me: [1, 1, 2, 2] })).toEqual({
      kind: 'behind',
      name: 'sofia',
      wins: 0
    });
  });

  it('keeps the name of a player who has none', () => {
    const entries = table({ sofia: [2, 0, 4, 0], me: [1, 0, 2, 0] }).map((entry) => ({
      ...entry,
      display_name: entry.user_id === 'me' ? 'me' : null
    }));
    expect(leagueHeadline({ entries, userId: 'me', nextMatch: null })).toEqual({
      kind: 'behind',
      name: null,
      wins: 1
    });
  });
});
