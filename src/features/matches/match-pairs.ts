import type { ManagementParticipant } from './match-management-model';
import type { MatchRosterEntry, PlannedTeam } from './match-registration-model';

export type PairGroup = {
  group: number;
  /** The four players in accepted order. */
  players: MatchRosterEntry[];
  /** The players' current attempts in the same order; null when the organizer read lacks one. */
  attemptIds: [string, string, string, string] | null;
  paired: boolean;
  /** A split was saved for a different set of players. */
  needsNewPairs: boolean;
};

/** Every full group of the roster, with its planned split. */
export function pairGroups(
  roster: MatchRosterEntry[],
  participants: ManagementParticipant[]
): PairGroup[] {
  const groups = new Map<number, MatchRosterEntry[]>();
  for (const entry of roster) {
    if (entry.participation !== 'playing' || entry.group_number === null) continue;
    groups.set(entry.group_number, [...(groups.get(entry.group_number) ?? []), entry]);
  }
  return [...groups]
    .filter(([, players]) => players.length === 4)
    .sort(([a], [b]) => a - b)
    .map(([group, entries]) => {
      const players = [...entries].sort((a, b) => a.accepted_order - b.accepted_order);
      const members = players.map((player) =>
        participants.find((entry) => entry.accepted_order === player.accepted_order)
      );
      const [a, b, c, d] = members.map((member) => member?.attempt_id);
      const paired = players.filter((player) => player.planned_team === 'team_a').length === 2;
      return {
        group,
        players,
        attemptIds: a && b && c && d ? [a, b, c, d] : null,
        paired,
        needsNewPairs: !paired && members.some((member) => member?.has_planned_pair)
      };
    });
}

type Four<T> = readonly [T, T, T, T];
export type PairSplit<T> = { teamA: [T, T]; teamB: [T, T] };

/** Four players can only be split three ways: the first plays with one of the other three. */
export function pairSplits<T>([a, b, c, d]: Four<T>): PairSplit<T>[] {
  return [
    { teamA: [a, b], teamB: [c, d] },
    { teamA: [a, c], teamB: [b, d] },
    { teamA: [a, d], teamB: [b, c] }
  ];
}

/** The split that is set, as an index of `pairSplits`; the first one when none is. */
export function plannedSplitIndex(teams: (PlannedTeam | null | undefined)[]): number {
  const [first, ...others] = teams;
  const partner = first ? others.indexOf(first) : -1;
  return Math.max(partner, 0);
}

/** First names; the full name when two players share one. */
export function shortNames(players: { display_name: string | null }[], unnamed: string): string[] {
  const full = players.map((player) => player.display_name?.trim() || unnamed);
  const first = full.map((name) => name.split(/\s+/u)[0] ?? name);
  return first.map((name, index) =>
    first.filter((other) => other === name).length > 1 ? full[index]! : name
  );
}

/** Pairs whose averages differ by at most this many hundredths of a level are even. */
const EVEN_HUNDREDTHS = 10;

export type PairBalance = {
  /** Average level of each pair. */
  teamA: number;
  teamB: number;
  /** Average of the two pair averages. */
  overall: number;
  even: boolean;
};

type PairLevels = readonly [number | null, number | null];

/** Computed in hundredths, so 0.10 apart is not lost to floating point. Null if a level is missing. */
export function pairBalance(teamA: PairLevels, teamB: PairLevels): PairBalance | null {
  const sum = (levels: PairLevels) => {
    const [first, second] = levels;
    return first === null || second === null
      ? null
      : Math.round(first * 100) + Math.round(second * 100);
  };
  const a = sum(teamA);
  const b = sum(teamB);
  if (a === null || b === null) return null;
  return {
    teamA: Math.round(a / 2) / 100,
    teamB: Math.round(b / 2) / 100,
    overall: Math.round((a + b) / 4) / 100,
    even: Math.abs(a - b) / 2 <= EVEN_HUNDREDTHS
  };
}
