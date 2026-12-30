export const RESULT_LEVEL_UNAVAILABLE_REASONS = [
  'not_player',
  'ranked_blocked',
  'level_missing',
  'later_match',
  'already_rated',
  'inactive'
] as const;
export type ResultLevelUnavailableReason = (typeof RESULT_LEVEL_UNAVAILABLE_REASONS)[number];

/** The caller's own level change if a result were confirmed now. Never another player's. */
export type ResultLevelEstimate =
  | { status: 'estimated'; before: number; after: number; delta: number }
  | { status: 'not_rated' }
  | { status: 'unavailable'; reason: ResultLevelUnavailableReason };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function level(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 7;
}

/** Strict: anything unexpected is null, so no number is shown that the database did not give. */
export function parseResultLevelEstimate(value: unknown): ResultLevelEstimate | null {
  if (!record(value)) return null;
  const keys = Object.keys(value).length;
  if (value.status === 'not_rated') return keys === 1 ? { status: 'not_rated' } : null;
  if (value.status === 'unavailable') {
    const reason = RESULT_LEVEL_UNAVAILABLE_REASONS.find((item) => item === value.reason);
    return reason && keys === 2 ? { status: 'unavailable', reason } : null;
  }
  const { status, before, after, delta } = value;
  if (status !== 'estimated' || keys !== 4 || !level(before) || !level(after)) return null;
  // Levels have two decimals; the tolerance only covers binary floating point.
  return typeof delta === 'number' && Math.abs(after - before - delta) < 0.001
    ? { status, before, after, delta }
    : null;
}
