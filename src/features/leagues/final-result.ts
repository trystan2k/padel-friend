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

/**
 * Who stands on the podium: qualified players only, numbered 1-2-3 among themselves, so a player
 * below the minimum leaves no gap. Players sharing a table place share the block. The table keeps
 * its own places.
 */
export function podiumPlaces<T extends Row>(entries: readonly T[]) {
  const qualified = entries.filter((entry) => entry.award_eligible);
  return qualified.flatMap((entry) => {
    // Competition numbering: two first places leave no second.
    const better = qualified.filter((other) => other.position < entry.position).length;
    const place = ([1, 2, 3] as const)[better];
    return place ? [{ entry, place }] : [];
  });
}
