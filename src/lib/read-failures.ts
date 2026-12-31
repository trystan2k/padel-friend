import { isClientErrorCode } from './client-error-codes';
import { isTransportFailure } from './connectivity';

/** Loader data with values that stand for a failed read, not for an answer. `*`: all of it. */
export type WithReadFailures = { readFailures?: string[] };

/**
 * A lost request or a server failure. A refusal, a missing page, a lost session and a redirect are
 * answers of the server.
 */
export function isReadFailure(error: unknown) {
  if (isTransportFailure(error)) return true;
  if (!(error instanceof Error)) return false;
  if (isClientErrorCode(error.message)) return error.message === 'OPERATION_FAILED';
  return !/UNAUTHENTICATED|FORBIDDEN|NOT_FOUND|NOT_ELIGIBLE|DENIED|INVALID/.test(error.message);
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
  const failed = new Set<string>();
  const mark = (broken: boolean, ...keys: string[]) => {
    if (broken) for (const key of keys) failed.add(key);
  };
  /** For a `catch` of its own. */
  const caught = (error: unknown, ...keys: string[]) => mark(isReadFailure(error), ...keys);
  const answered = <T>(answer: T, ...keys: string[]) => {
    mark(isFailedAnswer(answer), ...keys);
    return answer;
  };
  return {
    mark,
    caught,
    answered,
    /** A server function read that falls back to `fallback` when it throws. */
    read: <T, F>(promise: Promise<T>, fallback: F, ...keys: string[]): Promise<T | F> =>
      promise.then(
        (answer) => answered(answer, ...keys),
        (error: unknown) => {
          caught(error, ...keys);
          return fallback;
        }
      ),
    /** The loader's result; it carries the marks only when something failed. */
    done: <T extends object>(data: T): T & WithReadFailures =>
      failed.size === 0 ? data : { ...data, readFailures: [...failed] }
  };
}

export type ReadTracker = ReturnType<typeof trackReads>;
