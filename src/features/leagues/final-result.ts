import type { LeagueStandingEntry } from './league-standings-contracts';

type Row = Pick<LeagueStandingEntry, 'position' | 'award_eligible'>;

/**
 * Who the final award goes to, read from a table in its own order: the best place among the players
 * who reached the minimum. Several players share it when they share that place. `runnerUp` is the
 * next qualified player, never one below the minimum.
 */
export function finalResult<T extends Row>(entries: readonly T[]) {
  const qualified = entries.filter((entry) => entry.award_eligible);
  const best = qualified[0]?.position;
  return {
    winners: qualified.filter((entry) => entry.position === best),
    runnerUp: qualified.find((entry) => entry.position !== best)
  };
}
