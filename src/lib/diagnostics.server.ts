import { AsyncLocalStorage } from 'node:async_hooks';
import { toClientError } from './client-error.server';

// Server-only structured diagnostics (PRD §59). Correlation context is request-scoped through
// AsyncLocalStorage (available under nodejs_compat): concurrent requests on one isolate never see
// each other's ID, and nothing here is module-global per-request state.

export type DiagnosticEvent =
  | 'auth.failure'
  | 'match.create'
  | 'match.join'
  | 'result.submit'
  | 'result.review'
  | 'result.reject'
  | 'result.confirm'
  | 'request.failure'
  | 'rating.failure'
  | 'replay.start'
  | 'replay.complete'
  | 'replay.fail'
  | 'league.close'
  | 'push.failure'
  | 'scheduled.sweep'
  | 'privacy.case'
  | 'alert.send'
  | 'function.fallback';

export type DiagnosticOutcome = 'success' | 'failure' | 'rejected' | 'race';

type DiagnosticContext = { kind: 'request' | 'job'; id: string };
type FieldValue = string | number | boolean | null;

type Failure = { failure: string; source?: string; severe: boolean; attempt: number };
type Operation = {
  name: string;
  started: number;
  /** Failed calls that have not recovered, oldest first. Keys stay in memory, never logged. */
  failures: Map<string, Failure>;
  reported: boolean;
};

const storage = new AsyncLocalStorage<DiagnosticContext & { operation?: Operation }>();
const SAFE_FIELD_KEYS = new Set([
  'code',
  'stage',
  'count',
  'status',
  'source',
  'attempt',
  'durationMs',
  'reference',
  'job',
  'decision',
  'retryable',
  'operation',
  'failure'
]);
const SAFE_CODE = /^[A-Z][A-Z0-9_]{2,63}$/;
const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,80}$/;

/** Ingress always mints its own ID: a client-supplied value is never trusted or echoed. */
export function newCorrelationId(): string {
  return crypto.randomUUID();
}

export function runWithDiagnostics<T>(context: DiagnosticContext, task: () => T): T {
  if (!/^[A-Za-z0-9_:-]{1,64}$/.test(context.id)) throw new Error('CORRELATION_ID_INVALID');
  return storage.run(Object.freeze({ ...context }), task);
}

export function currentCorrelation(): DiagnosticContext | undefined {
  const store = storage.getStore();
  return store && { kind: store.kind, id: store.id };
}

/** Opaque reference an operator can match against logs; safe to show a user. */
export function requestReference(): string | null {
  return storage.getStore()?.id ?? null;
}

/** Only stable upper-snake error codes survive; provider/SQL text becomes INTERNAL. */
export function safeErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return SAFE_CODE.test(message) ? message : 'INTERNAL';
}

// Answers that tell the caller "this could not be done right now", as opposed to a domain rejection.
const RETURNED_FALLBACKS = new Set([
  'unavailable',
  'UNAVAILABLE',
  'STATISTICS_UNAVAILABLE',
  'INVALID_STATISTICS_RESPONSE'
]);
// A database rule with an unfortunate name, not a failure.
const NOT_A_FALLBACK = 'LEVEL_REVIEW_RATING_UNAVAILABLE';
// Thrown codes that do not mean "the answer could not be read" when no call was seen to fail.
const UNEXPLAINED = new Set(['SERVICE_ROLE_UNAVAILABLE', 'MATCH_PHOTO_UNAVAILABLE']);

function isFallbackCode(code: unknown): code is string {
  return typeof code === 'string' && RETURNED_FALLBACKS.has(code);
}

function isThrownFallback(code: string) {
  if (code === NOT_A_FALLBACK) return false;
  return code === 'INTERNAL' || /(_UNAVAILABLE|_FAILED)$|^INVALID_\w+_RESPONSE$/.test(code);
}

// Codes that are causes themselves, although they are named like a wrapper around one.
const NOTED_CAUSES = new Set([
  'PUSH_CONFIG_UNAVAILABLE',
  'PUSH_RESERVATION_UNAVAILABLE',
  'SERVICE_ROLE_UNAVAILABLE'
]);

/** An application code such as MATCH_LIST_UNAVAILABLE: it says what failed, not why. */
function isWrapper(code: string) {
  return /_(UNAVAILABLE|FAILED)$/.test(code) && !NOTED_CAUSES.has(code);
}

/** Whether a line written by the handler is the one line of its operation. */
function claimsOperation(operation: Operation, outcome: DiagnosticOutcome, code: unknown) {
  if (isFallbackCode(code)) return true;
  if (outcome !== 'failure') return false;
  return (
    mainFailure(operation)?.severe === true || (typeof code === 'string' && isThrownFallback(code))
  );
}

/** The latest severe failure, otherwise the latest one. */
function mainFailure({ failures }: Operation) {
  const all = [...failures.values()];
  return all.findLast((failure) => failure.severe) ?? all.at(-1);
}

/** The cause to report when no call was seen to fail. */
function unrecordedFailure(code: string) {
  if (UNEXPLAINED.has(code)) return 'UNKNOWN';
  // 'ERROR' is a returned `{ status: 'error' }` with no code of its own.
  const unreadable =
    code === 'ERROR' || isFallbackCode(code) || /_UNAVAILABLE$|^INVALID_\w+_RESPONSE$/.test(code);
  return unreadable ? 'UNREADABLE_RESPONSE' : 'UNKNOWN';
}

function operationFields(operation: Operation, code: string) {
  const failure = mainFailure(operation);
  return {
    operation: operation.name,
    failure: failure?.failure ?? unrecordedFailure(code),
    source: failure?.source,
    attempt: failure?.attempt,
    durationMs: Date.now() - operation.started
  };
}

function safeValue(value: unknown): FieldValue | undefined {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string')
    return SAFE_TOKEN.test(value) && !value.includes('.') && value.length <= 64 ? value : undefined;
  return undefined;
}

/**
 * Emits one JSON line. Fields are allowlisted by key AND value shape, so cookies, JWTs, e-mail
 * addresses, Push endpoints/keys, SQL payloads and newline injection cannot be logged even by
 * mistake: anything not a short token is dropped, never truncated into the log.
 */
export function emitDiagnostic(
  event: DiagnosticEvent,
  outcome: DiagnosticOutcome,
  fields: Record<string, unknown> = {}
) {
  const context = storage.getStore();
  const operation = context?.operation;
  const code = fields.code;
  // The first line written inside an operation that reports a fallback or a severe failure is
  // that operation's one line: it gains the real cause here, and the fallback middleware stays
  // silent. A domain rejection the caller may swallow must not take that place.
  let merged = fields;
  if (operation && !operation.reported && claimsOperation(operation, outcome, code)) {
    operation.reported = true;
    const added = operationFields(operation, typeof code === 'string' ? code : 'INTERNAL');
    // The failed RPC or table says more than a caller's generic source such as 'server-function'.
    merged = { ...added, ...fields, ...(added.source ? { source: added.source } : {}) };
  }
  const safe: Record<string, FieldValue> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (!SAFE_FIELD_KEYS.has(key)) continue;
    const accepted = safeValue(value);
    if (accepted !== undefined) safe[key] = accepted;
  }
  const line = {
    event,
    outcome,
    at: new Date().toISOString(),
    ...(context ? { [context.kind === 'request' ? 'requestId' : 'jobId']: context.id } : {}),
    ...safe
  };
  // Business outcomes (success, or a rejected decision without an error code) are not failures.
  const businessOutcome = outcome === 'success' || (outcome === 'rejected' && !('code' in safe));
  (businessOutcome ? console.info : console.error)(JSON.stringify(line));
}

/** Records the ACTUAL outcome of an operation (never "attempted") and its duration. */
export async function traceOperation<T>(
  event: DiagnosticEvent,
  classify: (result: T) => { outcome: DiagnosticOutcome; code?: string },
  task: () => Promise<T>,
  fields: Record<string, unknown> = {}
): Promise<T> {
  const started = Date.now();
  try {
    const result = await task();
    const { outcome, code } = classify(result);
    emitDiagnostic(event, outcome, { ...fields, code, durationMs: Date.now() - started });
    return result;
  } catch (error) {
    emitDiagnostic(event, 'failure', {
      ...fields,
      code: safeErrorCode(error),
      durationMs: Date.now() - started
    });
    // The diagnostic above already holds the safe server-side code; the caller only ever sees the mapped error.
    throw toClientError(error);
  }
}

/** Called for a failed remote call; outside an operation it does nothing. */
export function isObservingOperation() {
  return storage.getStore()?.operation !== undefined;
}

export function recordFailure(
  key: string,
  failure: { failure: string; source?: string; severe: boolean }
) {
  const failures = storage.getStore()?.operation?.failures;
  if (!failures) return;
  const attempt = (failures.get(key)?.attempt ?? 0) + 1;
  // Re-inserted so that the map stays ordered by the latest failure.
  failures.delete(key);
  failures.set(key, { ...failure, attempt });
}

/** The same call succeeded after all: it is not to blame for anything. */
export function clearFailure(key: string) {
  storage.getStore()?.operation?.failures.delete(key);
}

/**
 * Keeps a swallowed error visible. A severe failure already recorded is closer to the cause, and
 * so is any recorded failure when the swallowed error only wraps it.
 */
export function noteFailure(error: unknown) {
  const operation = storage.getStore()?.operation;
  if (!operation) return;
  const recorded = mainFailure(operation);
  if (recorded?.severe) return;
  const code = safeErrorCode(error);
  if (recorded && isWrapper(code)) {
    // Swallowed after all, so a refused call is now what the answer is missing.
    recorded.severe = true;
    return;
  }
  recordFailure(`noted:${code}`, {
    failure: code === 'INTERNAL' ? 'UNKNOWN' : code,
    severe: true
  });
}

/** Runs work whose failures say nothing about the current answer: same request ID, no operation. */
export function outsideOperation<T>(task: () => T): T {
  const context = currentCorrelation();
  return context ? storage.run(context, task) : task();
}

/** The fallback the caller is receiving, or undefined for any other answer. */
function returnedFallback(name: string, result: unknown, failed: boolean) {
  if (!result || typeof result !== 'object' || result instanceof Response) return undefined;
  const code: unknown = Reflect.get(result, 'code');
  if (isFallbackCode(code)) return code.toUpperCase();
  const status: unknown = Reflect.get(result, 'status');
  if (status === 'unavailable' || Reflect.get(result, 'result') === 'unavailable') {
    // A match that does not exist, or is hidden from this player, is not a failure.
    return name === 'getMatchEvent' && !failed ? undefined : 'UNAVAILABLE';
  }
  return status === 'error' && code === undefined ? 'ERROR' : undefined;
}

function reportFallback(operation: Operation, answer: { result: unknown } | { error: unknown }) {
  // Logging must never change the answer.
  try {
    if (operation.reported) return;
    const failed = mainFailure(operation)?.severe === true;
    let code: string | undefined;
    if ('error' in answer) {
      // Redirects, notFound() and Response objects are routing, not failures.
      if (!(answer.error instanceof Error)) return;
      const thrown = safeErrorCode(answer.error);
      if (thrown === NOT_A_FALLBACK) return;
      code = isThrownFallback(thrown) ? thrown : undefined;
    } else {
      code = returnedFallback(operation.name, answer.result, mainFailure(operation) !== undefined);
    }
    code ??= failed ? 'PARTIAL' : undefined;
    if (code === undefined) return;
    emitDiagnostic('function.fallback', 'failure', {
      code,
      ...operationFields(operation, code)
    });
  } catch {
    // Nothing safe to do: the line is lost, the answer is not.
  }
}

/**
 * Runs one server function and writes one log line when it answers with a fallback, or when a
 * failure was swallowed on the way. The result or error reaches the caller unchanged.
 */
export async function observeOperation<T>(
  name: string,
  task: () => Promise<T>,
  answerOf: (value: T) => unknown = (value) => value
): Promise<T> {
  const context = currentCorrelation();
  if (!context) return task();
  const operation: Operation = {
    name,
    started: Date.now(),
    failures: new Map(),
    reported: false
  };
  return storage.run({ ...context, operation }, async () => {
    try {
      const value = await task();
      reportFallback(operation, { result: answerOf(value) });
      return value;
    } catch (error) {
      reportFallback(operation, { error });
      // guard-allow: raw-throw rethrows the handler's own error so the response does not change
      throw error;
    }
  });
}

/**
 * Classifier for command results. Success statuses: 'ok' (most commands), 'accepted' | 'pending'
 * (match.join), 'approved' (registration decision). 'rejected' without a code is a decision
 * outcome; { status: 'error' | 'conflict', code } are failures/races.
 */
export function classifyCommandResult(result: unknown): {
  outcome: DiagnosticOutcome;
  code?: string;
} {
  if (!result || typeof result !== 'object') return { outcome: 'failure', code: 'INTERNAL' };
  const status: unknown = Reflect.get(result, 'status');
  if (status === 'ok' || status === 'accepted' || status === 'pending' || status === 'approved')
    return { outcome: 'success' };
  // A committed registration decision of "rejected" is a business outcome, not an error: no code.
  if (status === 'rejected' && !Reflect.has(result, 'code')) return { outcome: 'rejected' };
  if (status === 'conflict') return { outcome: 'race', code: 'CONFLICT' };
  const raw: unknown = Reflect.get(result, 'code');
  const code = typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_') : 'INTERNAL';
  const race = /^(CONFLICT|STALE|FULL|VERSION|SUPERSEDED|ALREADY)/.test(code);
  return { outcome: race ? 'race' : 'rejected', code: SAFE_CODE.test(code) ? code : 'INTERNAL' };
}
