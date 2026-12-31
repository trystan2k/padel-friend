import {
  COMMUNITY_RPC_ERROR_CODES,
  GENERIC_CLIENT_ERROR_CODES,
  MATCH_LEAGUE_ERROR_CODES
} from './client-error-codes';
import { isTransportFailure } from './connectivity';

/**
 * Loader data with values that stand for a failed read, not for an answer. Each entry is the data
 * keys of one failure, joined by `+`: they are kept or replaced together. `*`: all of the data.
 */
export type WithReadFailures = {
  readFailures?: string[];
  /** The server's answer must show as it is: a re-read keeps no older value over it. */
  readFinal?: boolean;
  /** Set by a re-read on the entries whose values it kept from before. */
  readKept?: string[];
};

/**
 * The codes a server function answers with on purpose: a refusal, a missing record, input it does
 * not take or a rule that says no. Anything else, a response that cannot be read included, is a
 * failed read. Tested against the features' own lists.
 */
const REFUSALS: ReadonlySet<string> = new Set([
  ...COMMUNITY_RPC_ERROR_CODES,
  ...MATCH_LEAGUE_ERROR_CODES,
  ...GENERIC_CLIENT_ERROR_CODES.filter((code) => code !== 'OPERATION_FAILED'),
  'PLAYER_NOT_ONBOARDED',
  'PROVISIONAL_PLAYER_RESTRICTED',
  'INCOMPLETE_PLAYER_STATE',
  'NOT_COMMUNITY_MEMBER',
  'COMMUNITY_MEMBER_NOT_FOUND',
  'INVALID_HOME_INPUT',
  'INVALID_COMMUNITY_INPUT',
  'INVALID_MATCH_INPUT',
  'INVALID_PLAYER_INPUT',
  'INVALID_PRIVACY_REQUEST',
  'INVALID_PUSH_INPUT',
  'INVALID_RATING_INPUT',
  'STATISTICS_NOT_FOUND',
  'STATISTICS_UNAUTHENTICATED',
  'INVALID_STATISTICS_INPUT',
  'INVALID_STATISTICS_MATCHUP',
  'INVALID_STATISTICS_PAIR',
  'INVALID_STATISTICS_QUARTET',
  'NOTIFICATION_INVITATION_REJECTED',
  'PRIVACY_REQUEST_ACCOUNT_REQUIRED',
  'PRIVACY_REQUEST_NOT_FOUND',
  'PRIVACY_REQUEST_NOT_WITHDRAWABLE',
  'PRIVACY_REQUEST_RATE_LIMITED',
  'PRIVACY_REQUESTS_DISABLED',
  'PUSH_DISABLED',
  'INVALID_LEAGUE_INPUT',
  'LEAGUE_FORBIDDEN',
  'LEAGUE_CREATION_DISABLED',
  'LEAGUE_NOT_FOUND',
  'LEAGUE_NAME_INVALID',
  'LEAGUE_DESCRIPTION_INVALID',
  'LEAGUE_MINIMUM_INVALID',
  'LEAGUE_END_MODE_INVALID',
  'LEAGUE_START_DATE_INVALID',
  'LEAGUE_START_IN_PAST',
  'LEAGUE_END_DATE_REQUIRED',
  'LEAGUE_END_DATE_NOT_ALLOWED',
  'LEAGUE_END_NOT_AFTER_START',
  'LEAGUE_END_IN_PAST',
  'LEAGUE_CHANGES_INVALID',
  'LEAGUE_INVALID_INPUT',
  'LEAGUE_INVALID_STATE',
  'LEAGUE_NOT_DUE',
  'LEAGUE_ACTIVE_EXISTS',
  'LEAGUE_CLOSE_NOT_MANUAL',
  'LEAGUE_PERIOD_LOCKED',
  'LEAGUE_START_LOCKED',
  'LEAGUE_VERSION_CONFLICT',
  'LEAGUE_REQUEST_CONFLICT',
  'LEAGUE_STANDINGS_VERSION_INVALID',
  'LEAGUE_STANDINGS_VERSION_NOT_FOUND',
  'INVALID_LEVEL_REVIEW_INPUT',
  'LEVEL_REVIEW_UNAUTHENTICATED',
  'LEVEL_REVIEW_FORBIDDEN',
  'LEVEL_REVIEW_NOT_FOUND',
  'LEVEL_REVIEW_INVALID_ARGUMENT',
  'LEVEL_REVIEW_DUPLICATE_ACTIVE',
  'LEVEL_REVIEW_RATE_LIMITED',
  'LEVEL_REVIEW_RATING_UNAVAILABLE',
  'LEVEL_REVIEW_IDEMPOTENCY_CONFLICT',
  'LEVEL_REVIEW_INVALID_TRANSITION',
  'LEVEL_REVIEW_RESOLUTION_CONFLICT',
  'LEVEL_REVIEW_TARGET_OUT_OF_RANGE',
  'LEVEL_REVIEW_STALE_RATING',
  'LEVEL_REVIEW_RELIABILITY_INVALID'
]);

/** A lost request or a server failure. A refusal and a redirect are answers of the server. */
export function isReadFailure(error: unknown) {
  return isTransportFailure(error) || (error instanceof Error && !REFUSALS.has(error.message));
}

/** True when `data` shows a failed read of one of `keys`, also one hidden by older values. */
export function missedRead(data: WithReadFailures, ...keys: string[]) {
  return [...(data.readFailures ?? []), ...(data.readKept ?? [])].some((entry) =>
    entry.split('+').some((key) => key === '*' || keys.includes(key))
  );
}

/** Server functions also answer a failure as data: `{ status: 'error' }`, maybe with a code. */
function isFailedAnswer(answer: unknown) {
  if (!answer || typeof answer !== 'object' || Reflect.get(answer, 'status') !== 'error')
    return false;
  const code: unknown = Reflect.get(answer, 'code');
  return typeof code !== 'string' || /unavailable$/i.test(code);
}

/**
 * For one run of a loader that turns failed reads into data: names the data keys each failure
 * stands behind, so that a re-read keeps the values it had and says that the page is out of date
 * (see keep-page-on-lost-read).
 */
export function trackReads() {
  const failed: string[][] = [];
  const ties: Array<{ keys: string[]; together: string[] }> = [];
  let refused = false;
  const mark = (broken: boolean, ...keys: string[]) => {
    if (broken) failed.push(keys);
  };
  /** For a `catch` of its own. */
  const caught = (error: unknown, ...keys: string[]) => {
    const broken = isReadFailure(error);
    refused ||= !broken;
    mark(broken, ...keys);
  };
  const entry = (keys: string[]) => {
    const tied = ties
      .filter((tie) => tie.keys.some((key) => keys.includes(key)))
      .flatMap((tie) => tie.together);
    return [...new Set([...keys, ...tied])].join('+');
  };
  const answered = <T>(answer: T, ...keys: string[]) => {
    mark(isFailedAnswer(answer), ...keys);
    return answer;
  };
  return {
    mark,
    caught,
    answered,
    /** Restoring any of `keys` restores `together` too: the two describe the same facts. */
    tie: (keys: string[], together: string[]) => void ties.push({ keys, together }),
    /** True when a read threw an answer of the server, such as a lost session. */
    threwRefusal: () => refused,
    /** A server function read that falls back to `fallback` when it throws. */
    read: <T, F>(promise: Promise<T>, fallback: F, ...keys: string[]): Promise<T | F> =>
      promise.then(
        (answer) => answered(answer, ...keys),
        (error: unknown) => {
          caught(error, ...keys);
          return fallback;
        }
      ),
    /**
     * The loader's result; it carries the marks only when something failed. With `keepNothing` the
     * page is still out of date, but no older value may replace what the server answered now.
     */
    done: <T extends object>(data: T, keepNothing = false): T & WithReadFailures => {
      if (failed.length === 0) return data;
      const marked = { ...data, readFailures: [...new Set(failed.map(entry))] };
      return keepNothing ? { ...marked, readFinal: true } : marked;
    }
  };
}

export type ReadTracker = ReturnType<typeof trackReads>;
