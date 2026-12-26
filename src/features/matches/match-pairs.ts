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
