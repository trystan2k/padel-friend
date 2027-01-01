import type { LeagueNextMatch } from './league-contracts';
import type { LeagueStandingEntry } from './league-standings-contracts';

/** What the top of a live League says to the viewer. Values only: the screens own the words. */
export type LeagueHeadline =
  | { kind: 'not_in_league' }
  /** Nobody has a result yet. */
  | { kind: 'no_results' }
  /** Others have results, the viewer has none. */
  | { kind: 'first_match' }
  /** Alone in first. `wins` ahead of the next player: 0 when ahead on a tie rule only. */
  | { kind: 'leads'; wins: number }
  | { kind: 'shares_lead' }
  /**
   * Winning the next match passes `name`, one place ahead. `leads` says it also puts the viewer
   * alone in first; `anyWin` is false when only a 2–0 win does it.
   */
  | { kind: 'beat'; name: string | null; leads: boolean; anyWin: boolean }
  /** `name` is one place ahead. 0 wins: level on wins, behind on a tie rule. */
  | { kind: 'behind'; name: string | null; wins: number };

type Standing = Pick<
  LeagueStandingEntry,
  'user_id' | 'display_name' | 'position' | 'matches' | 'wins' | 'losses' | 'sets_won' | 'sets_lost'
>;
type Score = Pick<Standing, 'wins' | 'losses' | 'sets_won' | 'sets_lost'>;

/** Negative when `a` ranks above `b`: the order of `league_rank_counters`. */
const compare = (a: Score, b: Score) =>
  b.wins - a.wins ||
  a.losses - b.losses ||
  b.sets_won - b.sets_lost - (a.sets_won - a.sets_lost) ||
  b.sets_won - a.sets_won;

/** The record after one decided match: two sets for the winners, `lost` (0 or 1) for the losers. */
const after = (score: Score, won: boolean, lost: number): Score => ({
  wins: score.wins + (won ? 1 : 0),
  losses: score.losses + (won ? 0 : 1),
  sets_won: score.sets_won + (won ? 2 : lost),
  sets_lost: score.sets_lost + (won ? lost : 2)
});

/**
 * Plays the viewer's win with the real order: the partner wins too and both opponents lose. Null
 * unless both pairs are set, an opponent is one place ahead and the win passes that player.
 */
function winToPass(
  entries: readonly Standing[],
  self: Standing,
  ahead: readonly Standing[],
  nextMatch: LeagueNextMatch | null
): LeagueHeadline | null {
  const { own_team: ownTeam, players } = nextMatch ?? { own_team: null, players: [] };
  if (ownTeam === null || players.length !== 3 || players.some(({ team }) => team === null))
    return null;
  const target = ahead.find((entry) =>
    players.some((player) => player.player_id === entry.user_id && player.team !== ownTeam)
  );
  if (!target) return null;

  const outcome = (setsLost: number) => {
    const table = new Map<string, Score>(entries.map((entry) => [entry.user_id, entry]));
    const none: Score = { wins: 0, losses: 0, sets_won: 0, sets_lost: 0 };
    for (const player of [{ player_id: self.user_id, team: ownTeam }, ...players]) {
      const score = table.get(player.player_id) ?? none;
      table.set(player.player_id, after(score, player.team === ownTeam, setsLost));
    }
    const mine = table.get(self.user_id)!;
    return {
      passes: compare(mine, table.get(target.user_id)!) < 0,
      leads: [...table].every(([id, score]) => id === self.user_id || compare(mine, score) < 0)
    };
  };
  const narrow = outcome(1);
  const straight = outcome(0);
  const leads = straight.leads;
  if (!leads && !straight.passes) return null;
  return {
    kind: 'beat',
    name: target.display_name,
    leads,
    anyWin: leads ? narrow.leads : narrow.passes
  };
}

/** `entries` is the live table in its own order; `userId` the viewer. The first case that holds. */
export function leagueHeadline({
  entries,
  userId,
  nextMatch
}: {
  entries: readonly Standing[];
  userId: string;
  nextMatch: LeagueNextMatch | null;
}): LeagueHeadline {
  const self = entries.find((entry) => entry.user_id === userId);
  if (!self) return { kind: 'not_in_league' };
  if (entries.every((entry) => entry.matches === 0)) return { kind: 'no_results' };
  if (self.matches === 0) return { kind: 'first_match' };
  if (self.position === 1) {
    if (entries.some((entry) => entry !== self && entry.position === 1))
      return { kind: 'shares_lead' };
    const second = entries.find((entry) => entry !== self);
    return { kind: 'leads', wins: second ? self.wins - second.wins : 0 };
  }
  // The nearest place above the viewer; several players may share it.
  const better = entries.filter((entry) => entry.position < self.position);
  const nearest = better.at(-1)!.position;
  const ahead = better.filter((entry) => entry.position === nearest);
  return (
    winToPass(entries, self, ahead, nextMatch) ?? {
      kind: 'behind',
      name: ahead[0]!.display_name,
      wins: ahead[0]!.wins - self.wins
    }
  );
}
